import { prisma } from "../../store/db.js";

export type RepositoryInput = {
  providerRepoId: string;
  name: string;
  pathWithNamespace: string;
  webUrl: string;
  defaultBranch?: string | null;
  visibility?: string | null;
};

// Upserts every repository and makes the user's connected list match `repos` exactly,
// so repos the user deselected are disconnected.
export async function setUserRepositories(
  userId: string,
  provider: string,
  repos: RepositoryInput[],
) {
  const saved = await prisma.$transaction(
    repos.map(({ providerRepoId, ...fields }) =>
      prisma.repository.upsert({
        where: { provider_providerRepoId: { provider, providerRepoId } },
        create: { provider, providerRepoId, ...fields },
        update: fields,
        select: { id: true },
      }),
    ),
  );
  const repositoryIds = saved.map((repo) => repo.id);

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

export function listUserRepositories(userId: string) {
  return prisma.repository.findMany({
    where: { users: { some: { userId } } },
    orderBy: { pathWithNamespace: "asc" },
  });
}
