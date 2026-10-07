import { inngest } from "./../client.js";
import { api } from "../../../util/gitlabApi.js";
import { isGenerated } from "../../../diff/hunks.js";
import {
  indexMergeRequestChanges,
  type ChangedFile,
  type ChangedFileStatus,
} from "../../../indexer/mr.js";

/**
 * Event:
 *
 *   {
 *    "name": "gitlab/mergeRequest.indexing",
 *    "data": {
 *      "event_type":"merge_request",
 *      "object_attributes":{
 *        "id":"116",
 *        "project_id":"75672520"
 *      }
 *    },
 *    "user": {}
 *  }
 */
export const gitlabMRIndexing = inngest.createFunction(
  {
    id: "gitlab-mr-indexing",
    triggers: { event: "gitlab/mergeRequest.indexing" },
  },
  async ({ event, step }) => {
    const { event_type, object_attributes } = event.data;

    if (event_type !== "merge_request") {
      return { message: "Unsupported event type.", skipped: true };
    }

    const { id, project_id: projectId } = object_attributes;

    const mrDetails = await step.run(
      "Fetch Merge Request Details",
      async () => {
        try {
          const [mrDetails, project] = await Promise.all([
            api.MergeRequests.show(projectId, id),
            api.Projects.show(projectId),
          ]);
          return {
            id: mrDetails.id,
            // Each repo gets its own collection, named exactly after the repo
            collectionName: project.path as string,
            number: mrDetails.iid,
            headSha: mrDetails.diff_refs?.head_sha ?? null,
          };
        } catch (error) {
          console.error("Error fetching merge request details:", error);
          throw error;
        }
      },
    );

    if (!mrDetails?.headSha) {
      return {
        message: "Merge request details or head sha not found.",
        skipped: true,
      };
    }

    const changes = await step.run(
      "Fetch Merge Request Changes",
      async () => {
        try {
          const changesResults = await api.MergeRequests.showChanges(
            projectId,
            id,
          );
          return changesResults.changes
            .map((change) => ({
              fileName: change.new_path,
              previousFilePath: change.old_path,
              status: change.renamed_file
                ? "renamed"
                : change.new_file
                  ? "added"
                  : change.deleted_file
                    ? "deleted"
                    : "modified",
            }))
            .filter((change) => !isGenerated(change.fileName));
        } catch (error) {
          console.error("Error fetching merge request changes:", error);
          throw error;
        }
      },
    );

    if (changes.length === 0) {
      return {
        message: "No indexable changes found for the merge request.",
        skipped: true,
      };
    }

    const changedFiles = await step.run(
      "Fetch Changed File Contents",
      async () => {
        const files: ChangedFile[] = [];

        for (const change of changes as Array<
          Omit<ChangedFile, "content">
        >) {
          if (change.status === "deleted") {
            files.push({ ...change, content: null });
            continue;
          }

          try {
            const raw = await api.RepositoryFiles.showRaw(
              projectId,
              change.fileName,
              mrDetails.headSha!,
            );
            files.push({
              ...change,
              content: typeof raw === "string" ? raw : null,
            });
          } catch (error) {
            console.error(
              `Error fetching content for "${change.fileName}":`,
              error,
            );
            files.push({ ...change, content: null });
          }
        }

        return files;
      },
    );

    const result = await step.run(
      "Index Merge Request Changes",
      async () =>
        indexMergeRequestChanges(changedFiles, mrDetails.collectionName),
    );

    return result;
  },
);
