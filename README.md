# GitLab MR Agent

An Inngest-powered agent that reviews GitLab merge requests and generates their descriptions using LLMs, with code indexed in Qdrant and traces exported to Jaeger via OpenTelemetry.

## Prerequisites

- Node.js (v20+) and npm
- Docker (for Inngest, Jaeger, and Qdrant)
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

## Running dependencies

The app depends on three services. Start each in its own terminal (or with `-d` to run detached).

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

## Running the app

Start the app in dev mode (auto-restarts on changes):

```bash
npm run dev
```

Or run it once:

```bash
npm start
```

The server listens on `PORT` (default `3000`) and exposes the Inngest endpoint at `/api/inngest`.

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
| `npm run parse` | Run the standalone tree-sitter parser |
