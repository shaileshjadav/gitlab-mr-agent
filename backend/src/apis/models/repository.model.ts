import type { IndexingStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../store/db.js";

export type RepositoryInput = {
  providerRepoId: string;
  name: string;
  pathWithNamespace: string;
  webUrl: string;
  defaultBranch?: string | null;
  visibility?: string | null;
};

// Never send the webhook secret hash to API clients.
const publicFields = { omit: { webhookSecretHash: true } } as const;

// Creates or refreshes the rows for these provider repositories and returns them.
export function upsertRepositories(provider: string, repos: RepositoryInput[]) {
  return prisma.$transaction(
    repos.map(({ providerRepoId, ...fields }) =>
      prisma.repository.upsert({
        where: { provider_providerRepoId: { provider, providerRepoId } },
        create: { provider, providerRepoId, ...fields },
        update: fields,
      }),
    ),
  );
}

// Makes the user's connected repositories exactly `repositoryIds`.
export async function setUserRepositoryLinks(userId: string, repositoryIds: string[]) {
  await prisma.$transaction([
    prisma.userRepository.deleteMany({
      where: { userId, repositoryId: { notIn: repositoryIds } },
    }),
    prisma.userRepository.createMany({
      data: repositoryIds.map((repositoryId) => ({ userId, repositoryId })),
      skipDuplicates: true,
    }),
  ]);
}

export function setRepositoryWebhook(
  repositoryId: string,
  webhook: { webhookId: string; webhookSecretHash: string } | null,
) {
  return prisma.repository.update({
    where: { id: repositoryId },
    data: webhook ?? { webhookId: null, webhookSecretHash: null },
  });
}

// Of these repositories, the ones no user is connected to any more but that still have a webhook.
export function findOrphanedRepositoriesWithWebhook(repositoryIds: string[]) {
  return prisma.repository.findMany({
    where: { id: { in: repositoryIds }, users: { none: {} }, webhookId: { not: null } },
  });
}

// updateMany so an indexing run for a repo that isn't connected (e.g. a manually sent event) is a no-op.
export function setRepositoryIndexingStatus(provider: string, providerRepoId: string, indexingStatus: IndexingStatus) {
  return prisma.repository.updateMany({
    where: { provider, providerRepoId },
    data: { indexingStatus },
  });
}

export function findRepositoryByProviderId(provider: string, providerRepoId: string) {
  return prisma.repository.findUnique({
    where: { provider_providerRepoId: { provider, providerRepoId } },
  });
}

// The repository if this user is connected to it, otherwise null.
export function findUserRepository(userId: string, repositoryId: string) {
  return prisma.repository.findFirst({
    ...publicFields,
    where: { id: repositoryId, users: { some: { userId } } },
  });
}

export function listUserRepositories(userId: string) {
  return prisma.repository.findMany({
    ...publicFields,
    where: { users: { some: { userId } } },
    orderBy: { pathWithNamespace: "asc" },
  });
}
