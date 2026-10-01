import type { ReviewStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../store/db.js";

export type MergeRequestInput = {
  iid: number;
  title: string;
  webUrl?: string | null;
  authorUsername?: string | null;
  sourceBranch?: string | null;
  targetBranch?: string | null;
  state?: string | null;
  headSha?: string | null;
};

export type ThreadInput = {
  category: string;
  severity: string;
  filePath?: string | null;
  lineNumber?: number | null;
  description: string;
  suggestion?: string | null;
};

// Creates or refreshes the MR's row from the provider and marks a review as started.
export function startMergeRequestReview(repositoryId: string, { iid, ...fields }: MergeRequestInput) {
  return prisma.mergeRequest.upsert({
    where: { repositoryId_iid: { repositoryId, iid } },
    create: { repositoryId, iid, ...fields, reviewStatus: "in_progress" },
    update: { ...fields, reviewStatus: "in_progress" },
  });
}

// How many merge requests the repository has had created this calendar month (UTC), for the monthly review limit.
// Looked up by provider ids, so the caller doesn't need the repository row first.
export function countMergeRequestsThisMonth(provider: string, providerRepoId: string) {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  return prisma.mergeRequest.count({
    where: {
      repository: { provider, providerRepoId },
      createdAt: { gte: monthStart, lt: nextMonthStart },
    },
  });
}

// Swaps the MR's threads for this review's suggestions and marks the review completed, atomically.
export async function completeMergeRequestReview(mergeRequestId: string, threads: ThreadInput[]) {
  await prisma.$transaction([
    prisma.mergeRequestThread.deleteMany({ where: { mergeRequestId } }),
    prisma.mergeRequestThread.createMany({
      data: threads.map((thread) => ({ mergeRequestId, ...thread })),
    }),
    prisma.mergeRequest.update({
      where: { id: mergeRequestId },
      data: { reviewStatus: "completed", reviewedAt: new Date() },
    }),
  ]);
}

// A repository's merge requests for listing: summary fields only, threads are fetched separately.
export function listRepositoryMergeRequests(repositoryId: string) {
  return prisma.mergeRequest.findMany({
    where: { repositoryId },
    select: {
      id: true,
      iid: true,
      title: true,
      webUrl: true,
      sourceBranch: true,
      targetBranch: true,
      state: true,
      reviewStatus: true,
      reviewedAt: true,
      updatedAt: true,
    },
    orderBy: { iid: "desc" },
  });
}

// Looked up by provider ids, since the caller (e.g. a failure handler) only has the event payload.
export function setMergeRequestReviewStatus(
  provider: string,
  providerRepoId: string,
  iid: number,
  reviewStatus: ReviewStatus,
) {
  return prisma.mergeRequest.updateMany({
    where: { iid, repository: { provider, providerRepoId } },
    data: { reviewStatus },
  });
}
