import { z } from "zod";

import { mapWithConcurrency } from "./concurrency.js";

const GITLAB_URL = process.env.GITLAB_URL ?? "https://gitlab.com";

// GitLab roles: Guest 10, Planner 15, Reporter 20, Developer 30, Maintainer 40, Owner 50.
// 10 = every project the user is a member of, whatever their role. Raise it (e.g. 30) to hide read-only projects.
const MIN_ACCESS_LEVEL = 10;
// Safety cap so one huge account can't make sign-in hang: 20 pages × 100 = 2,000 projects.
const MAX_PROJECT_PAGES = 20;
// Page requests in flight at once, to stay well within GitLab rate limits.
const PAGE_CONCURRENCY = 5;

const gitlabUserSchema = z.object({
  id: z.number(),
  username: z.string().nullish(),
  name: z.string().nullish(),
  email: z.string().nullish(),
  avatar_url: z.string().nullish(),
});

const gitlabProjectSchema = z.object({
  id: z.number(),
  name: z.string(),
  path_with_namespace: z.string(),
  web_url: z.string(),
  default_branch: z.string().nullish(),
  visibility: z.string().nullish(),
});

export type GitLabUser = z.infer<typeof gitlabUserSchema>;
export type GitLabProject = z.infer<typeof gitlabProjectSchema>;

function gitlabGet(path: string, token: string) {
  return fetch(`${GITLAB_URL}/api/v4${path}`, {
    headers: { authorization: `Bearer ${token}` },
  });
}

// Resolves the user a GitLab OAuth token belongs to; returns null when GitLab rejects the token.
export async function fetchGitLabUser(
  token: string,
): Promise<GitLabUser | null> {
  const res = await gitlabGet("/user", token);
  if (!res.ok) return null;

  return gitlabUserSchema.parse(await res.json());
}

// Every non-archived project the token's user is a member of (personal, group, and shared), at MIN_ACCESS_LEVEL or above.
// Page 1 tells us the page count (x-total-pages), then the rest are fetched in parallel.
// `simple=true` returns ~5x less JSON and is 2-3x faster, and still includes every field we store.
export async function fetchGitLabProjects(
  token: string,
): Promise<GitLabProject[]> {
  async function fetchPage(page: number) {
    const params = new URLSearchParams({
      membership: "true",
      min_access_level: String(MIN_ACCESS_LEVEL),
      archived: "false",
      simple: "true",
      order_by: "last_activity_at",
      per_page: "100",
      page: String(page),
    });

    const res = await gitlabGet(`/projects?${params}`, token);
    if (!res.ok) {
      throw new Error(`GitLab projects request failed with ${res.status}`);
    }

    return {
      projects: z.array(gitlabProjectSchema).parse(await res.json()),
      totalPages: Number(res.headers.get("x-total-pages")) || 1,
    };
  }

  const first = await fetchPage(1);
  const lastPage = Math.min(first.totalPages, MAX_PROJECT_PAGES);
  const remainingPages = Array.from({ length: lastPage - 1 }, (_, i) => i + 2);
  const rest = await mapWithConcurrency(
    remainingPages,
    PAGE_CONCURRENCY,
    fetchPage,
  );

  // A project whose activity changes mid-fetch can move between pages, so dedupe by id.
  const byId = new Map(
    [first, ...rest].flatMap((page) => page.projects).map((p) => [p.id, p]),
  );
  return [...byId.values()];
}

// Why GitLab refused a webhook change, in terms the UI can show.
export type GitLabHookError =
  | "insufficient_role"
  | "insufficient_scope"
  | "not_found"
  | "failed";

async function hookError(res: Response): Promise<GitLabHookError> {
  if (res.status === 404) return "not_found";
  if (res.status === 403) {
    // Missing `api` scope is reported as {"error":"insufficient_scope"}; missing Maintainer role as a plain 403.
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error === "insufficient_scope"
      ? "insufficient_scope"
      : "insufficient_role";
  }
  return "failed";
}

// Adds a project webhook for merge request and push events. Needs the `api` scope and Maintainer role.
export async function createGitLabProjectHook(
  token: string,
  projectId: string,
  hook: { url: string; secretToken: string },
): Promise<
  { ok: true; hookId: string } | { ok: false; error: GitLabHookError }
> {
  const res = await fetch(
    `${GITLAB_URL}/api/v4/projects/${encodeURIComponent(projectId)}/hooks`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        url: hook.url,
        token: hook.secretToken,
        merge_requests_events: true,
        push_events: true,
        enable_ssl_verification: true,
      }),
    },
  );
  if (!res.ok) return { ok: false, error: await hookError(res) };

  const { id } = z.object({ id: z.number() }).parse(await res.json());
  return { ok: true, hookId: String(id) };
}

// Removes a project webhook; an already-deleted hook counts as success.
export async function deleteGitLabProjectHook(
  token: string,
  projectId: string,
  hookId: string,
) {
  const res = await fetch(
    `${GITLAB_URL}/api/v4/projects/${encodeURIComponent(projectId)}/hooks/${encodeURIComponent(hookId)}`,
    { method: "DELETE", headers: { authorization: `Bearer ${token}` } },
  );
  if (res.ok || res.status === 404) return { ok: true as const };
  return { ok: false as const, error: await hookError(res) };
}

// GitLab's id for a username, or null if no such user. Any signed-in user can look up other users.
export async function fetchGitLabUserIdByUsername(
  token: string,
  username: string,
): Promise<number | null> {
  const res = await gitlabGet(
    `/users?${new URLSearchParams({ username })}`,
    token,
  );
  if (!res.ok)
    throw new Error(`GitLab users request failed with ${res.status}`);

  const [user] = z.array(z.object({ id: z.number() })).parse(await res.json());
  return user?.id ?? null;
}

// Makes the user a project member with at least `accessLevel`. Membership inherited from a group counts.
// Adding members needs the `api` scope and Maintainer role (the same as webhooks).
export async function ensureGitLabProjectMember(
  token: string,
  projectId: string,
  userId: number,
  accessLevel: number,
): Promise<{ ok: true } | { ok: false; error: GitLabHookError }> {
  const membersUrl = `${GITLAB_URL}/api/v4/projects/${encodeURIComponent(projectId)}/members`;
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };

  // `members/all` includes inherited members; 404 means the user isn't a member at all.
  const existing = await fetch(`${membersUrl}/all/${userId}`, { headers });
  console.log("Existing member check", {
    projectId,
    userId,
    status: existing.status,
  });
  if (existing.ok) {
    const { access_level } = z
      .object({ access_level: z.number() })
      .parse(await existing.json());
    if (access_level >= accessLevel) return { ok: true };
  } else if (existing.status !== 404) {
    return { ok: false, error: await hookError(existing) };
  }

  const body = JSON.stringify({ user_id: userId, access_level: accessLevel });
  const added = await fetch(membersUrl, { method: "POST", headers, body });
  if (added.ok) return { ok: true };
  // 409: already a direct member, but with a lower role than we need; raise it.
  if (added.status !== 409) return { ok: false, error: await hookError(added) };

  const raised = await fetch(`${membersUrl}/${userId}`, {
    method: "PUT",
    headers,
    body,
  });
  return raised.ok
    ? { ok: true }
    : { ok: false, error: await hookError(raised) };
}
