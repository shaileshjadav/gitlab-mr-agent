# CodeOrin — an event-driven AI agent for GitLab merge requests

▶️ **[Watch the demo video](codeorin-demo.mp4)**

CodeOrin (the backend's internal name is **Codesight**) is an AI code-review agent for GitLab. When a merge request is opened, it writes the MR description, reviews the diff, and posts inline review threads. When new commits are pushed, it checks whether each open thread was fixed: it resolves the threads that were and replies on the ones that weren't.

The agent has no request/response loop and no long-running process of its own. It is a set of **event-driven, durable workflows** run on **[Inngest](https://www.inngest.com/)**. GitLab webhooks become Inngest events, each event starts a step function, and each step either calls GitLab, queries the vector store, or runs an LLM agent. Inngest is the **harness** around the agents: it handles triggering, retries, memoization, idempotency, fan-out and failure handling, so each agent only takes a prompt and returns typed output.

```
repo/
├── backend/    Express API + Inngest functions + LLM agents + code indexer (TypeScript)
├── frontend/   Next.js app: GitLab sign-in, repository connection, landing page
└── .github/    CI/CD: build on GitHub Actions, ship to the server, migrate, restart with pm2
```

For setup and run commands, see [`backend/README.md`](backend/README.md).

---

## Architecture at a glance

```
                ┌──────────────┐  OAuth sign-in   ┌───────────────────┐
   Developer ──▶│  Next.js UI  │─────────────────▶│  Express REST API │
                └──────────────┘  connect repos   │   (/api/*)        │
                                                  └─────────┬─────────┘
                                creates webhook + adds bot  │  emits gitlab/repo.indexing
                                                            ▼
┌────────────┐  MR webhook (X-Gitlab-Token)   ┌──────────────────────────┐
│   GitLab   │───────────────────────────────▶│ /api/webhooks/gitlab     │
│            │                                │  verify → dispatch event │
│            │◀───────── comments, ───────┐   └────────────┬─────────────┘
└────────────┘  descriptions, resolves    │                │ inngest.send(...)
                                          │                ▼
                                          │   ┌──────────────────────────┐
                                          │   │   Inngest (event bus +   │
                                          │   │   durable step runner)   │
                                          │   └────────────┬─────────────┘
                                          │                │ invokes /api/inngest
                                          │                ▼
                                          │   ┌──────────────────────────┐      ┌─────────────┐
                                          └───│  Inngest functions       │─────▶│ LLM endpoint│
                                              │  (agent workflows)       │      │ (OpenAI-    │
                                              │  ┌─ editorAgent          │      │ compatible, │
                                              │  ├─ reviewAgent          │      │ e.g. Ollama)│
                                              │  └─ threadResolverAgent  │      └─────────────┘
                                              └──────┬───────────┬───────┘
                                                     │           │
                                            ┌────────▼───┐  ┌────▼──────┐
                                            │  Qdrant    │  │ Postgres  │
                                            │ (code RAG) │  │ (Prisma)  │
                                            └────────────┘  └───────────┘
```

| Layer | Technology | Role |
| --- | --- | --- |
| Ingress | Express 5 | REST API for the UI, GitLab webhook receiver, and the Inngest `serve()` endpoint at `/api/inngest` |
| Orchestration / harness | Inngest | Event bus and durable execution engine for every agent workflow |
| Agents | `@openai/agents` (Agents SDK) + Zod | LLM agents with **structured outputs** (JSON-schema-constrained) |
| Model | Any OpenAI-compatible endpoint (default: a local Ollama model, e.g. `qwen`) | Inference; configured with `OPENAI_BASE_URL` / `LLM_MODEL` |
| Retrieval (RAG) | Qdrant + `nomic-embed-text` embeddings | Per-repo vector collections of AST-chunked source code |
| Code parsing | tree-sitter (JS/TS, Python, Go, Java, C/C++, Ruby, PHP, CSS) | Symbol-aware chunking for higher-quality retrieval |
| State | PostgreSQL + Prisma 7 | Users, connected repos, webhook secrets, MRs, review threads, indexing status |
| Observability | OpenTelemetry → Jaeger | Optional span processor that maps Agents SDK spans (agent, turn, generation, token usage) onto OTel |
| Frontend | Next.js + NextAuth (GitLab provider) | Sign-in and repository selection |

---

## The harness: why Inngest

An LLM agent is not deterministic. Calls are slow, they time out, models return bad JSON, and GitLab rate-limits. Running agents inside an HTTP request handler is fragile. CodeOrin puts every agent call inside an **Inngest step function**, so the platform supplies what the agent would otherwise have to build itself:

- **Event-driven triggers.** Functions subscribe to named events (`triggers: { event: "gitlab/mergeRequest.review" }`). The webhook handler only verifies the request, emits an event and returns `202 Accepted`. All heavy work is asynchronous.
- **Durable steps (`step.run`).** Each unit of work (fetch the MR, retrieve context, run the editor agent, post comments) is a named, checkpointed step. Inngest memoizes each step's output. If a later step fails, the retry replays from the checkpoint instead of re-running earlier LLM calls or re-posting comments.
- **Automatic retries.** A transient failure (an LLM timeout, a 5xx from GitLab) retries only the failed step.
- **Failure hooks (`onFailure`).** When retries run out, the hook moves the database record to a terminal `failed` state, so an MR is never stuck `in_progress` and a repository is never stuck `indexing`.
- **Idempotency keys.** GitLab redelivers webhooks. `gitlab-mr-update` is keyed on `project_id + iid + newrev`, so each new MR head is processed exactly once.
- **Event chaining / fan-out (`step.sendEvent`).** One workflow can start another. After a review, `gitlab-mr-review` emits `gitlab/mergeRequest.indexing` so the MR's changes are embedded for future reviews.
- **Step batching for long jobs.** Whole-repo indexing is split into steps of `FILES_PER_STEP` files each, so a large repository never exceeds a single function invocation's limits.
- **Local dev server.** The Inngest Dev Server (`localhost:8288`) shows every event, run, step input/output and retry. It is the main tool for debugging agent behaviour.

---

## Event catalogue

| Event | Emitted by | Handled by (Inngest function) | Purpose |
| --- | --- | --- | --- |
| `gitlab/repo.indexing` | `PUT /api/repositories` when a repo is newly connected | `gitlab-repo-indexing` | Bootstrap the RAG index: embed the whole default branch into Qdrant |
| `gitlab/mergeRequest.review` | Webhook: MR `open` / `reopen` | `gitlab-mr-review` | Generate the MR description, review the diff, post inline threads |
| `gitlab/mergeRequest.update` | Webhook: MR `update` with `oldrev` (new commits pushed) | `gitlab-mr-update` | Resolve or reply to open threads; review newly pushed code |
| `gitlab/mergeRequest.indexing` | `gitlab-mr-review` (chained via `step.sendEvent`) | `gitlab-mr-indexing` | Keep the vector index in step with the MR's changes |

All other GitLab MR actions (close, approve, label changes…) are ignored by `dispatchGitLabEvent` in `backend/src/apis/services/webhook.service.ts`.

---

## End-to-end flow

### 1. Onboarding: connect a repository

1. The user signs in with GitLab OAuth (NextAuth). The frontend calls `POST /api/users/upsert`. The backend never trusts client-supplied identity: the `requireGitLabToken` middleware resolves the user by calling GitLab's `/api/v4/user` with the bearer token.
2. `/repositories/connect` lists the projects where the user is Maintainer or Owner (`GET /api/repositories/available`).
3. On save (`PUT /api/repositories`), for each newly selected repo the backend:
   - creates a **project webhook** that sends only merge request events, with its own random secret. Only the secret's SHA-256 hash is stored.
   - adds the **review bot** user (`GITLAB_BOT_USERNAME`) as a Developer, so it can comment on and edit MRs.
   - emits `gitlab/repo.indexing` and marks the repo `queued`.

### 2. Knowledge ingestion: `gitlab-repo-indexing`

The agent needs to know the codebase, not only the diff. This workflow builds that **long-term memory**:

```
Mark Indexing → Resolve Project → Fetch Repository Tree → [Reset Collection] →
Index Files 1-25 → Index Files 26-50 → … → Mark Indexed
```

- Files are filtered with skip lists (vendored dirs, lockfiles, generated code) and fetched with bounded concurrency.
- Each file is parsed with **tree-sitter** and split into **symbol-level chunks** (functions, classes, declarations), so retrieval returns meaningful units of code rather than arbitrary text windows.
- Chunks are embedded (`nomic-embed-text`, 768-d) and upserted into a **Qdrant collection named after the repo**. Each repository gets its own isolated index.

### 3. Agent run: `gitlab-mr-review`

Triggered when an MR is opened or reopened. Each step below is a checkpointed `step.run`:

| # | Step | What happens |
| --- | --- | --- |
| 1 | Fetch Merge Request Details | MR metadata + `diff_refs` (base/start/head SHAs) from the GitLab API |
| 2 | Check Monthly Review Limit | Usage guardrail (`MAX_REVIEWS_PER_MONTH` per project) |
| 3 | Save Merge Request | Upsert the MR in Postgres with `review_status = in_progress` |
| 4 | Fetch Merge Request Changes | Per-file unified diffs |
| 5 | Fetch semantic search results | **RAG context building.** Each diff is parsed into hunks and turned into a query; `retrieveContext` searches Qdrant, scoped to the same file first, falling back to repo-wide search |
| 6 | Generate MR description | Runs **`editorAgent`**. Structured output: description, DB changes, functional requirements, affected clients, release notes, issue link |
| 7 | Post Merge Request Description | Writes the generated Markdown into the MR description |
| 8 | Generate MR Review | Runs **`reviewAgent`** on the context, MR info, new description and diff. Structured output: a list of issues with `category`, `severity`, `fileName`, `lineNumber`, `description`, `suggestion`, `codeSnippet` |
| 9 | Save Review Threads | Persist the findings; mark the review `completed` |
| 10 | Post MR Review Discussions | Each issue is posted as an **inline diff discussion** anchored to the exact line, with a one-click GitLab ```` ```suggestion ```` block when a code fix is provided. Issues that aren't tied to a line become MR notes |
| 11 | `step.sendEvent` | Chains into `gitlab/mergeRequest.indexing` |

### 4. Feedback loop: `gitlab-mr-update`

When the author pushes new commits, the agent closes the loop on its own comments:

1. **Fetch Pushed Changes:** compare `oldrev → newrev`. A force-push is diffed from the merge base.
2. **Fetch Open Threads:** collect unresolved, resolvable diff discussions on files the push touched.
3. For each thread, run **`threadResolverAgent`** with the thread conversation, the file's diff in this push, and the line-numbered file after the push. It returns a typed verdict `{ addressed, comment }`:
   - `addressed: true` → the thread is **resolved** automatically.
   - `addressed: false` → the bot replies **"Not addressed yet"** with what is still missing.
4. Changed files with no open thread (new files, untouched files) go to **`reviewAgent`**, and its new findings are posted inline.

Every thread check and every thread update is its own step (`Check Thread <id>`, `Update Thread <id>`). One flaky LLM call retries alone, and threads that are already resolved are never processed twice.

### 5. Index maintenance: `gitlab-mr-indexing`

After a review, the changed files at the MR head are re-parsed and re-embedded. Deleted files, and the old path of a renamed file, are removed from the collection. MR-time and repo-time chunks use the same chunker, so search can't tell them apart.

---

## The agents

All agents use the OpenAI **Agents SDK** pointed at a self-hosted, OpenAI-compatible endpoint (`setDefaultOpenAIClient`). Each declares a Zod `outputType`, so the model is constrained to a JSON schema and the workflow gets typed objects instead of free text. That is what lets the harness act on model output safely (post to an exact line, resolve a thread).

| Agent | File | Input | Output schema |
| --- | --- | --- | --- |
| `editorAgent` ("Merge request editor") | `backend/src/agents/editor/agent.ts` | RAG context + MR info + diff | `MRDescriptionSchema` |
| `reviewAgent` ("Code reviewer") | `backend/src/agents/review/agent.ts` | RAG context + MR info + description + diff | `CodeIssuesOutputSchema` |
| `threadResolverAgent` ("Thread resolver") | `backend/src/agents/thread-resolver/agent.ts` | Thread + push diff + numbered file | `ThreadVerdictSchema` |

These are **single-turn agents orchestrated by a workflow**, not autonomous tool-calling loops. Inngest decides the control flow (what runs, in which order, what to retry). The agents only handle judgement: summarizing, finding issues, deciding whether a fix is complete. This keeps cost, latency and side effects predictable. A Qdrant vector-search tool (`backend/src/tools/vectorSearch.ts`) exists for a future version where the review agent fetches its own context.

---

## Guardrails and safety

- **Webhook authentication:** each repo has its own secret. Incoming `X-Gitlab-Token` values are checked in constant time against the stored SHA-256 hash for that project; anything else gets `401`.
- **Least-privilege bot:** the review bot is a Developer, the lowest role that can comment on and edit MRs.
- **Explicit opt-in scope:** only repositories the user selects are connected, and the backend re-validates every selection against the user's GitLab projects.
- **Usage cap:** `MAX_REVIEWS_PER_MONTH` per project.
- **Input budgeting:** generated files are skipped, file content sent to the model is truncated (`MAX_FILE_CHARS`), and diffs have a character budget.
- **Output validation:** invalid line numbers from the model (fractional or negative) are dropped before anchoring comments.

---

## Observability

- **Inngest Dev Server / Cloud:** a per-run timeline of every event, step, input, output and retry.
- **OpenTelemetry:** `backend/src/tracing/otelProcessor.ts` is an Agents SDK `TracingProcessor` that rebuilds agent → turn → generation spans as an OTel trace, with token usage as `gen_ai.usage.*` attributes. It exports over OTLP/HTTP to Jaeger, Tempo, SigNoz or any other OTel backend. Register it with the Agents SDK to turn it on; the endpoint and service name come from `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_SERVICE_NAME`.
- **Postgres state:** `repositories.indexing_status` and `merge_requests.review_status` show where each repo and MR is in its lifecycle. The frontend reads them.

---

## Data model (Prisma)

| Table | Holds |
| --- | --- |
| `users` | One row per GitLab identity |
| `repositories` | Connected projects, webhook id, webhook secret hash, `indexing_status` (`not_indexed → queued → indexing → indexed / failed`) |
| `user_repositories` | Which user connected which repo |
| `merge_requests` | Reviewed MRs, head SHA, `review_status` (`pending → in_progress → completed / failed`) |
| `merge_request_threads` | Each finding posted by the review agent |
| `waitlist_entries` | Pricing-page waitlist sign-ups |

---

## Running locally (short version)

```bash
cd backend
npm install && cp .env.example .env         # set LLM, GitLab bot, DB and webhook values
docker compose up -d                        # Postgres
docker run -p 8288:8288 -p 8289:8289 inngest/inngest \
  inngest dev -u http://host.docker.internal:3000/api/inngest   # Inngest Dev Server
docker run -p 6333:6333 qdrant/qdrant       # vector store
npm run db:migrate
npm run dev                                 # API + Inngest endpoint on :3000
ngrok http 3000                             # set WEBHOOK_BASE_URL to the https URL
```

Then start the frontend (`cd frontend && npm install && npm run dev`), sign in with GitLab, connect a repository and open an MR. Watch the run in the Inngest dashboard at http://localhost:8288.

To trigger a workflow by hand without GitLab, send an event from the Inngest dashboard, for example:

```json
{
  "name": "gitlab/mergeRequest.review",
  "data": {
    "event_type": "merge_request",
    "object_attributes": { "id": "116", "project_id": "75672520" }
  }
}
```

See [`backend/README.md`](backend/README.md) for all environment variables, Jaeger setup, migrations and the REST API reference.

---

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`. It builds on GitHub Actions (the tree-sitter grammars compile native code), packages `dist/` with the production `node_modules`, copies it to the server over SSH, runs `prisma migrate deploy` and restarts the process with **pm2**. A `concurrency` group ensures only one deploy runs at a time.
