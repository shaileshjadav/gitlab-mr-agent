import { inngest } from "../../tools/inngest/client.js";
import { mapWithConcurrency } from "../../util/concurrency.js";
import {
  createGitLabProjectHook,
  deleteGitLabProjectHook,
  ensureGitLabProjectMember,
  fetchGitLabProjects,
  fetchGitLabUserIdByUsername,
  type GitLabHookError,
  type GitLabProject,
} from "../../util/gitlab.js";
import { generateSecret, hashSecret } from "../../util/secrets.js";
import {
  findOrphanedRepositoriesWithWebhook,
  listUserRepositories,
  setRepositoryIndexingStatus,
  setRepositoryWebhook,
  setUserRepositoryLinks,
  upsertRepositories,
} from "../models/repository.model.js";
import { BOT_ACCESS_LEVEL, HOOK_CONCURRENCY } from "../../config/constant.js";

export type ConnectFailure = {
  providerRepoId: string;
  pathWithNamespace: string;
  error: GitLabHookError;
};

// The GitLab user (GITLAB_BOT_USERNAME) whose token (`GITLAB_BOT_TOKEN`) the review jobs run as. Required.
async function resolveBotUserId(token: string): Promise<number | "not_found"> {
  const username = process.env.GITLAB_BOT_USERNAME?.trim();

  if (!username) {
    throw new Error(
      "GITLAB_BOT_USERNAME is not configured; cannot add the review bot to repositories",
    );
  }

  return (await fetchGitLabUserIdByUsername(token, username)) ?? "not_found";
}

// Where GitLab delivers events. Must be publicly reachable; gitlab.com can't call localhost.
function gitlabWebhookUrl() {
  const base = process.env.WEBHOOK_BASE_URL?.replace(/\/+$/, "");
  return base ? `${base}/api/webhooks/gitlab` : null;
}

function toRepositoryInput(project: GitLabProject) {
  return {
    providerRepoId: String(project.id),
    name: project.name,
    pathWithNamespace: project.path_with_namespace,
    webUrl: project.web_url,
    defaultBranch: project.default_branch ?? null,
    visibility: project.visibility ?? null,
  };
}

// Projects the user could connect, fetched live from GitLab (nothing is stored), flagged if already connected.
export async function listAvailableGitLabRepositories(
  userId: string,
  token: string,
) {
  const [projects, connected] = await Promise.all([
    fetchGitLabProjects(token),
    listUserRepositories(userId),
  ]);
  const connectedIds = new Set(connected.map((repo) => repo.providerRepoId));

  return projects.map((project) => ({
    ...toRepositoryInput(project),
    connected: connectedIds.has(String(project.id)),
  }));
}

// Replaces the user's connected repositories with the selected GitLab project ids:
// 1. ids are checked against the user's own GitLab projects, so nobody can connect a repo they aren't a member of;
// 2. each selected repo gets the review bot (GITLAB_BOT_USERNAME) as a Developer member and a merge request + push
//    webhook (unless it already has one); repos where either fails (e.g. the user lost the Maintainer role) are reported
//    in `failures` and not connected;
// 3. repos the user deselected lose their webhook once no other user is connected to them.
export async function connectGitLabRepositories(
  userId: string,
  token: string,
  providerRepoIds: string[],
) {
  const webhookUrl = gitlabWebhookUrl();
  if (!webhookUrl)
    return { ok: false as const, error: "webhook_url_not_configured" as const };

  const selected = new Set(providerRepoIds);
  const projects = await fetchGitLabProjects(token);
  const allowed = projects.filter((project) =>
    selected.has(String(project.id)),
  );

  if (allowed.length !== selected.size) {
    const allowedIds = new Set(allowed.map((project) => String(project.id)));
    return {
      ok: false as const,
      error: "unknown_repositories" as const,
      unknownIds: [...selected].filter((id) => !allowedIds.has(id)),
    };
  }

  // TODO: Remove quadrant collection for same repo
  // A user can have only one connected project: adding a new one is refused while another is connected.
  const previous = await listUserRepositories(userId);
  const previousIds = new Set(previous.map((repo) => repo.providerRepoId));
  const added = [...selected].filter((id) => !previousIds.has(id));
  if (added.length > 0 && previous.length > 0)
    return { ok: false as const, error: "already_connected" as const };
  if (selected.size > 1)
    return { ok: false as const, error: "too_many_repositories" as const };

  const rows = await upsertRepositories(
    "gitlab",
    allowed.map(toRepositoryInput),
  );

  const botUserId = await resolveBotUserId(token);
  if (botUserId === "not_found")
    return { ok: false as const, error: "bot_user_not_found" as const };

  const failures: ConnectFailure[] = [];
  const results = await mapWithConcurrency(
    rows,
    HOOK_CONCURRENCY,
    async (repo) => {
      // Checked on every save, also for already-connected repos, so the bot is (re-)added wherever it's missing.
      // An already-connected repo stays connected if that fails; disconnecting it would also delete its webhook.
      const member = await ensureGitLabProjectMember(
        token,
        repo.providerRepoId,
        botUserId,
        BOT_ACCESS_LEVEL,
      );
      if (!member.ok && !repo.webhookId) {
        failures.push({
          providerRepoId: repo.providerRepoId,
          pathWithNamespace: repo.pathWithNamespace,
          error: member.error,
        });
        return null;
      }
      if (!member.ok)
        console.warn(
          `Couldn't add the review bot to ${repo.pathWithNamespace}: ${member.error}`,
        );

      if (repo.webhookId) return repo.id;

      const secret = generateSecret();
      const hook = await createGitLabProjectHook(token, repo.providerRepoId, {
        url: webhookUrl,
        secretToken: secret,
      });
      if (!hook.ok) {
        failures.push({
          providerRepoId: repo.providerRepoId,
          pathWithNamespace: repo.pathWithNamespace,
          error: hook.error,
        });
        return null;
      }

      await setRepositoryWebhook(repo.id, {
        webhookId: hook.hookId,
        webhookSecretHash: hashSecret(secret),
      });
      await queueRepositoryIndexing(repo);
      return repo.id;
    },
  );
  const connectedIds = results.filter((id): id is string => id !== null);

  await setUserRepositoryLinks(userId, connectedIds);
  await removeOrphanedWebhooks(
    token,
    previous.map((repo) => repo.id).filter((id) => !connectedIds.includes(id)),
  );

  return {
    ok: true as const,
    repositories: await listUserRepositories(userId),
    failures,
  };
}

// Starts the initial code index of a newly connected repo. A failed send is logged, not thrown: the repo is
// still connected (its webhook exists) and stays `not_indexed`, so indexing can be retried later.
async function queueRepositoryIndexing(repo: {
  provider: string;
  providerRepoId: string;
  defaultBranch: string | null;
  pathWithNamespace: string;
}) {
  try {
    await inngest.send({
      name: "gitlab/repo.indexing",
      data: {
        project_id: repo.providerRepoId,
        // Omitted when unknown; the function then falls back to the project's default branch.
        ...(repo.defaultBranch ? { ref: repo.defaultBranch } : {}),
        reset: false,
      },
    });
    await setRepositoryIndexingStatus(
      repo.provider,
      repo.providerRepoId,
      "queued",
    );
  } catch (error) {
    console.error(
      `Couldn't queue indexing for ${repo.pathWithNamespace}:`,
      error,
    );
  }
}

// Deletes the webhook of every disconnected repo nobody else uses. A failure is logged and the hook kept
// on record, so it isn't silently leaked; GitLab also stops calling hooks that keep failing.
async function removeOrphanedWebhooks(token: string, repositoryIds: string[]) {
  if (repositoryIds.length === 0) return;

  const orphans = await findOrphanedRepositoriesWithWebhook(repositoryIds);
  await mapWithConcurrency(orphans, HOOK_CONCURRENCY, async (repo) => {
    const result = await deleteGitLabProjectHook(
      token,
      repo.providerRepoId,
      repo.webhookId!,
    );
    if (result.ok) await setRepositoryWebhook(repo.id, null);
    else
      console.error(
        `Couldn't delete webhook ${repo.webhookId} on ${repo.pathWithNamespace}: ${result.error}`,
      );
  });
}
