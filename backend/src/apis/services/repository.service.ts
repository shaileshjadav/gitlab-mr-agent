import { fetchGitLabProjects } from "../../util/gitlab.js";
import { listUserRepositories, setUserRepositories } from "../models/repository.model.js";

// Projects the user could connect, fetched live from GitLab (nothing is stored), flagged if already connected.
export async function listAvailableGitLabRepositories(userId: string, token: string) {
  const [projects, connected] = await Promise.all([
    fetchGitLabProjects(token),
    listUserRepositories(userId),
  ]);
  const connectedIds = new Set(connected.map((repo) => repo.providerRepoId));

  return projects.map((project) => ({
    providerRepoId: String(project.id),
    name: project.name,
    pathWithNamespace: project.path_with_namespace,
    webUrl: project.web_url,
    defaultBranch: project.default_branch ?? null,
    visibility: project.visibility ?? null,
    connected: connectedIds.has(String(project.id)),
  }));
}

// Replaces the user's connected repositories with the selected GitLab project ids. Ids are checked
// against the user's own GitLab projects, so a user can never connect a repo they aren't a member of.
export async function connectGitLabRepositories(userId: string, token: string, providerRepoIds: string[]) {
  const selected = new Set(providerRepoIds);
  const projects = await fetchGitLabProjects(token);
  const allowed = projects.filter((project) => selected.has(String(project.id)));

  if (allowed.length !== selected.size) {
    const allowedIds = new Set(allowed.map((project) => String(project.id)));
    return { ok: false as const, unknownIds: [...selected].filter((id) => !allowedIds.has(id)) };
  }

  await setUserRepositories(
    userId,
    "gitlab",
    allowed.map((project) => ({
      providerRepoId: String(project.id),
      name: project.name,
      pathWithNamespace: project.path_with_namespace,
      webUrl: project.web_url,
      defaultBranch: project.default_branch,
      visibility: project.visibility,
    })),
  );

  return { ok: true as const, repositories: await listUserRepositories(userId) };
}
