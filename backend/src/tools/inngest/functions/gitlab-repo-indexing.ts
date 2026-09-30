import { inngest } from "./../client.js";
import { api } from "../../../util/gitlabApi.js";
import { mapWithConcurrency } from "../../../util/concurrency.js";
import { isIndexablePath } from "../../../indexer/parser.js";
import {
  indexMergeRequestChanges,
  type ChangedFile,
} from "../../../indexer/mr.js";
import { recreateCollection, EMBED_DIMS } from "../../../store/qdrant.js";
import { setRepositoryIndexingStatus } from "../../../apis/models/repository.model.js";

// Files per step: each step's output is persisted by Inngest, so keep batches small enough
// that a failure only retries a slice of the repo, and only counts (never file content) are returned
const FILES_PER_STEP = 25;
const BLOB_CONCURRENCY = 5;

type TreeFile = { path: string; blobId: string };

/**
 * Event:
 *
 *   {
 *    "name": "gitlab/repo.indexing",
 *    "data": {
 *      "project_id": "75672520",
 *      "ref": "main",        // optional, defaults to the project's default branch
 *      "reset": false        // optional, drop the collection before indexing
 *    },
 *    "user": {}
 *  }
 */
export const gitlabRepoIndexing = inngest.createFunction(
  {
    id: "gitlab-repo-indexing",
    triggers: { event: "gitlab/repo.indexing" },
    // Runs once retries are exhausted, so a repo never stays stuck in "indexing".
    onFailure: async ({ event }) => {
      const projectId = event.data.event.data?.project_id;
      if (projectId) await setRepositoryIndexingStatus("gitlab", String(projectId), "failed");
    },
  },
  async ({ event, step }) => {
    const { project_id: projectId, ref: requestedRef, reset = false } =
      event.data;

    if (!projectId) {
      return { message: "project_id is required.", skipped: true };
    }

    await step.run("Mark Indexing", () =>
      setRepositoryIndexingStatus("gitlab", String(projectId), "indexing"),
    );

    const { ref, collectionName } = await step.run(
      "Resolve Project",
      async () => {
        try {
          const project = await api.Projects.show(projectId);
          return {
            ref: (requestedRef ?? project.default_branch) as string,
            // Each repo gets its own collection, named exactly after the repo
            collectionName: project.path as string,
          };
        } catch (error) {
          console.error("Error fetching project details:", error);
          throw error;
        }
      },
    );

    const files = await step.run(
      "Fetch Repository Tree",
      async (): Promise<TreeFile[]> => {
        try {
          const tree = await api.Repositories.allRepositoryTrees(projectId, {
            ref,
            recursive: true,
            perPage: 100,
          });
          return tree
            .filter((node) => node.type === "blob" && isIndexablePath(node.path))
            .map((node) => ({ path: node.path, blobId: node.id }));
        } catch (error) {
          console.error("Error fetching repository tree:", error);
          throw error;
        }
      },
    );

    if (files.length === 0) {
      await step.run("Mark Indexed", () =>
        setRepositoryIndexingStatus("gitlab", String(projectId), "indexed"),
      );
      return {
        message: "No indexable source files found in the repository.",
        skipped: true,
      };
    }

    if (reset) {
      await step.run("Reset Collection", async () => {
        await recreateCollection(collectionName, EMBED_DIMS);
      });
    }

    const totals = {
      ref,
      totalFiles: files.length,
      indexedFiles: 0,
      indexedChunks: 0,
      skippedFiles: [] as string[],
    };

    for (let i = 0; i < files.length; i += FILES_PER_STEP) {
      const batch = files.slice(i, i + FILES_PER_STEP);
      const end = Math.min(i + FILES_PER_STEP, files.length);

      const result = await step.run(
        `Index Files ${i + 1}-${end}`,
        async () => {
          const changed = await mapWithConcurrency(
            batch,
            BLOB_CONCURRENCY,
            async (file): Promise<ChangedFile> => {
              let content: string | null = null;
              try {
                const blob = await api.Repositories.showBlobRaw(
                  projectId,
                  file.blobId,
                );
                content = typeof blob === "string" ? blob : await blob.text();
              } catch (error) {
                console.error(
                  `Error fetching blob for "${file.path}":`,
                  error,
                );
              }
              // "modified" makes the indexer clear this path's old chunks before re-embedding
              return {
                fileName: file.path,
                previousFilePath: null,
                status: "modified",
                content,
              };
            },
          );

          return indexMergeRequestChanges(changed, collectionName);
        },
      );

      totals.indexedFiles += result.indexedFiles;
      totals.indexedChunks += result.indexedChunks;
      totals.skippedFiles.push(...result.skippedFiles);
    }

    await step.run("Mark Indexed", () =>
      setRepositoryIndexingStatus("gitlab", String(projectId), "indexed"),
    );

    return totals;
  },
);
