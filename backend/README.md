# Codesight

An Inngest-powered agent that reviews GitLab merge requests and generates their descriptions using LLMs, with code indexed in Qdrant and traces exported to Jaeger via OpenTelemetry. It also exposes a small REST API (Express + Prisma/PostgreSQL) that the frontend calls to store signed-in users and their GitLab repositories.

## Prerequisites

- Node.js (v20+) and npm
- Docker (for PostgreSQL, Inngest, Jaeger, and Qdrant)
- Access to an OpenAI-compatible LLM endpoint (e.g. a local Ollama instance)
- A GitLab personal access token

## Installation

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file and fill in your own values:

   ```bash
   cp .env.example .env
   ```

   `npm install` also runs `prisma generate` (via `postinstall`), which writes the Prisma client to `src/generated/prisma` (git-ignored).

## Running dependencies

The app depends on four services. Start each in its own terminal (or with `-d` to run detached).

### PostgreSQL (users and repositories)

```bash
docker compose up -d
```

Starts Postgres 18 as `mr_agent_postgres` from `docker-compose.yml`, on host port **5433** (so it doesn't clash with another local Postgres on 5432). It matches the default `DATABASE_URL` in `.env.example`:

```
postgresql://mr_agent:mr_agent@localhost:5433/mr_agent?schema=public
```

### Inngest (event orchestration)

```bash
docker run -p 8288:8288 -p 8289:8289 inngest/inngest inngest dev -u http://host.docker.internal:3000/api/inngest
```

Inngest dashboard is available at http://localhost:8288.

### Jaeger (OpenTelemetry tracing)

```bash
docker run --name jaeger \
  -p 16686:16686 -p 4317:4317 -p 4318:4318 -p 5778:5778 -p 9411:9411 \
  cr.jaegertracing.io/jaegertracing/jaeger:2.20.0
```

Jaeger UI is available at http://localhost:16686.

### Qdrant (vector store)

```bash
docker run -p 6333:6333 -p 6334:6334 \
    -v "$(pwd)/qdrant_storage:/qdrant/storage:z" \
    qdrant/qdrant
```

Qdrant dashboard is available at http://localhost:6333/dashboard.

## Database migrations (Prisma)

The schema lives in `prisma/schema.prisma`, migrations in `prisma/migrations/`, and the Prisma CLI config in `prisma.config.ts` (it reads `DATABASE_URL` from `.env`).

Apply existing migrations to a fresh local database (run this after `docker compose up -d`):

```bash
npm run db:migrate
```

After changing `prisma/schema.prisma`, create and apply a new migration, giving it a descriptive name:

```bash
npm run db:migrate -- --name add_repositories
```

This also regenerates the Prisma client. Commit the new folder under `prisma/migrations/`.

In production / CI, apply committed migrations without prompting or generating new ones:

```bash
npm run db:deploy
```

Other useful commands:

| Command | Description |
| --- | --- |
| `npm run db:generate` | Regenerate the Prisma client after a schema change (no DB access) |
| `npm run db:studio` | Open Prisma Studio to browse/edit the data |
| `npx prisma migrate status` | Show which migrations are applied |
| `npx prisma migrate reset` | **Drop** the local database, re-apply all migrations (dev only, deletes all data) |

## Running the app

Start the app in dev mode (auto-restarts on changes):

```bash
npm run dev
```

Or run it once:

```bash
npm start
```

The server listens on `PORT` (default `3000`) and exposes the Inngest endpoint at `/api/inngest` and the REST API under `/api`.

## REST API

All endpoints take `Authorization: Bearer <GitLab OAuth access token>`. The backend never trusts user data from the request: the `requireGitLabToken` middleware resolves the user by calling `GITLAB_URL/api/v4/user` with the token, and returns `401` if the token is missing or rejected.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/users/upsert` | GitLab token | Create or refresh the signed-in user. Called by the frontend (NextAuth `signIn` callback) after every GitLab login. Does not touch repositories. |
| `GET` | `/api/repositories` | GitLab token + registered user | The user's **connected** repositories, from the database. |
| `GET` | `/api/repositories/available` | GitLab token + registered user | GitLab projects the user **could** connect, fetched live (not stored), each with a `connected` flag. |
| `PUT` | `/api/repositories` | GitLab token + registered user | Body `{ "providerRepoIds": ["123", ...] }`. Sets the connected repositories to this selection, adding a webhook and the review bot to each (see [Webhooks](#webhooks)). Returns `{ repositories, failures }`; repos whose webhook or bot membership couldn't be set up are in `failures` and not connected. `403` with `unknownIds` if any id isn't one of the user's GitLab projects; `503` if `WEBHOOK_BASE_URL` is unset or `GITLAB_BOT_USERNAME` doesn't match a GitLab user; `500` if `GITLAB_BOT_USERNAME` is unset. |
| `POST` | `/api/waitlist` | None (public) | Body `{ "email": "...", "plan": "free" \| "pro" \| "custom" }`. Adds the email to that plan's waitlist (`waitlist_entries`; billing isn't built yet). `204` on success, including when the email already joined that plan; `400` for an invalid email or plan. |
| `POST` | `/api/webhooks/gitlab` | Per-repo webhook secret (`X-Gitlab-Token`) | Receives GitLab merge request events. Called by GitLab, not users. |

Routes behind "registered user" also run `requireUser`, which returns `403` if the user has never signed in.

### Repositories

Codesight only works on repositories the user explicitly selects. GitLab OAuth can't scope a token to specific projects, so the selection is enforced by the app:

1. After sign-in the frontend shows `/repositories/connect`, a checkbox list built from `GET /api/repositories/available`: every non-archived project where the user is a **Maintainer or Owner** (`min_access_level=40`; personal, group, and shared projects, up to 2,000). Lower roles can't add the webhook or the review bot, so those projects aren't offered. `MIN_ACCESS_LEVEL` and the page cap are in `src/config/constant.ts`. The OAuth app needs the `read_api` scope for this.
2. Saving calls `PUT /api/repositories`. The backend re-fetches the user's projects from GitLab and only accepts ids from that list, so a user can never connect a project they aren't a member of. Metadata (name, default branch, visibility) is refreshed on every save.

Tables:

- `repositories`: one row per project, shared by all users, unique on `(provider, provider_repo_id)`.
- `user_repositories`: which user connected which repository. Each save rewrites it to match the selection exactly.

### Webhooks

Saving a selection also sets up a GitLab project webhook on each newly connected repository, with only **merge request events** enabled (push events are explicitly turned off; new commits on an MR arrive as an MR `update`), pointing at `WEBHOOK_BASE_URL/api/webhooks/gitlab`.

- **Permissions:** creating a hook needs the OAuth `api` scope and the **Maintainer or Owner** role on the project. Only such projects are listed, but if GitLab still refuses (e.g. the role changed since the list loaded, or the token lacks `api`) the repo comes back in `failures` with a reason and stays unconnected.
- **Review bot:** `GITLAB_BOT_USERNAME` (required) names the GitLab user behind `GITLAB_BOT_TOKEN`. Every save also makes that user a **Developer** on each selected repo (inherited group membership counts; a lower direct role is raised). Developer is the lowest role that can comment on and edit merge requests, and adding it needs the same `api` scope and Maintainer role as the hook. A newly selected repo where this fails is reported in `failures`; an already-connected repo stays connected and the failure is only logged.
- **One hook per repository**, shared by every user who connects it: created by the first user, and deleted (with the disconnecting user's token) when the last user disconnects the repo. `repositories.webhook_id` records it.
- **Secrets:** every hook gets its own random secret token. Only its SHA-256 (`webhook_secret_hash`) is stored; incoming requests are rejected with `401` unless `X-Gitlab-Token` matches the hash for the payload's project.
- **Events → Inngest:** a merge request that is opened or reopened sends `gitlab/mergeRequest.review`, which triggers the existing review function. An MR updated with new commits (`action: update` + `oldrev`) sends `gitlab/mergeRequest.update` with the old and new head (`oldrev`, `last_commit.id`), which `gitlab-mr-update` handles: every unresolved diff thread on a file the new commits changed is checked by the thread-resolver agent, then resolved if the new code addresses it or replied to with what is still missing. The pushed changes to files with no open thread (new files included) are then reviewed by the review agent and its findings posted on the MR. Other MR actions (close, approve, label changes…) are ignored, as are push events from hooks created before push events were turned off.

**Local development:** gitlab.com can't reach `localhost`, so expose the backend with a tunnel and set its HTTPS URL:

```bash
ngrok http 3000
# .env
WEBHOOK_BASE_URL=https://<your-subdomain>.ngrok-free.app
```

Hooks store the URL at creation time. If your tunnel URL changes, disconnect and reconnect the repositories (or edit the hook URL in GitLab → Settings → Webhooks).

### Code layout

The API follows a routes → controllers → models split, with services for logic that spans a util and a model:

```
src/
├── apis/
│   ├── routes/          # URL → middleware/controller wiring; index.ts is mounted at /api
│   ├── middlewares/     # authenticate.ts: requireGitLabToken, requireUser
│   ├── controllers/     # HTTP handling: read request, call services/models, send response
│   ├── services/        # repository.service.ts: list/validate/save selection + webhooks; webhook.service.ts: events → Inngest
│   └── models/          # Database access via Prisma
├── config/constant.ts   # Fixed values shared across the backend (GitLab roles, batch sizes, indexer skip lists…)
├── store/db.ts          # Prisma client (PostgreSQL via @prisma/adapter-pg)
├── util/gitlab.ts       # GitLab REST calls made with the user's OAuth token (user, projects, hooks)
└── util/secrets.ts      # Webhook secret generation and constant-time hash check
```

To add a resource: create `models/<name>.model.ts`, `controllers/<name>.controller.ts`, `routes/<name>.routes.ts`, and register the router in `routes/index.ts`. Protect it with `router.use(requireGitLabToken, requireUser)`; the controller then reads `res.locals.user` and `res.locals.gitlabToken`.

## Indexing the codebase

To index the repo's code into Qdrant for retrieval:

```bash
npm run index:code
```

To reset the index and re-run it from scratch:

```bash
npm run index:code:reset
```

## Other scripts

| Script | Description |
| --- | --- |
| `npm run build` | Compile TypeScript to JavaScript |
| `npm run typecheck` | Type-check without emitting output |
| `npm run parse [-- <repo>] [--reset]` | Parse a local checkout under `repo/` (default `popconssvc`; any path also works) into `.index/symbols.json` and index it into Qdrant |
| `npm run db:migrate` | Create/apply migrations in development (`prisma migrate dev`) |
| `npm run db:deploy` | Apply committed migrations in production (`prisma migrate deploy`) |
| `npm run db:generate` | Regenerate the Prisma client |
| `npm run db:studio` | Open Prisma Studio |
