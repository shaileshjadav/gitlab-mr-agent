import { api } from "@/lib/api"

export type Repository = {
  id: string
  provider: string
  providerRepoId: string
  name: string
  pathWithNamespace: string
  webUrl: string
  defaultBranch: string | null
  visibility: string | null
  indexingStatus: "not_indexed" | "queued" | "indexing" | "indexed" | "failed"
  updatedAt: string
}

// A GitLab project the user is a member of, fetched live; `connected` means it's already added to MR Agent.
export type AvailableRepository = Pick<
  Repository,
  "providerRepoId" | "name" | "pathWithNamespace" | "webUrl" | "defaultBranch" | "visibility"
> & { connected: boolean }

const auth = (token: string) => ({ headers: { authorization: `Bearer ${token}` } })

// These calls page through the user's GitLab projects on the backend, which takes a few seconds for large accounts.
const gitlabBacked = (token: string) => ({ ...auth(token), timeout: 30_000 })

export async function fetchRepositories(token: string) {
  const { data } = await api.get<Repository[]>("/api/repositories", auth(token))
  return data
}

export async function fetchAvailableRepositories(token: string) {
  const { data } = await api.get<AvailableRepository[]>("/api/repositories/available", gitlabBacked(token))
  return data
}

// Why the backend couldn't add its webhook to a repo (so the repo wasn't connected).
export type ConnectFailure = {
  providerRepoId: string
  pathWithNamespace: string
  error: "insufficient_role" | "insufficient_scope" | "not_found" | "failed"
}

// Connects exactly these GitLab project ids and adds a webhook to each; repos whose webhook failed are in `failures`.
export async function connectRepositories(token: string, providerRepoIds: string[]) {
  const { data } = await api.put<{ repositories: Repository[]; failures: ConnectFailure[] }>(
    "/api/repositories",
    { providerRepoIds },
    gitlabBacked(token),
  )
  return data
}
