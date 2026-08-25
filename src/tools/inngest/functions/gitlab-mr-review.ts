import { inngest } from "./../client.js";
import { api } from "../../../util/gitlabApi.js";
import { run } from "@openai/agents";
import { reviewAgent } from "../../../agents/review/agent.js";
import { editorAgent, MRDescription } from "../../../agents/editor/agent.js";
import parseDiff from "parse-diff";
import { buildDiffQuery } from "../../../diff/hunks.js";
import { retrieveContext } from "../../../agents/review/context.js";
import { reviewPrompt } from "../../../agents/review/prompt.js";

export const gitlabMRReview = inngest.createFunction(
  {
    id: "gitlab-mr-review",
    triggers: { event: "gitlab/mergeRequest.review" },
  },
  async ({ event, step }) => {
    const { event_type, object_attributes } = event.data;

    if (event_type === "merge_request") {
      const { id, project_id: projectId } = object_attributes;

      const mrDetails = await step.run(
        "Fetch Merge Request Details",
        async () => {
          try {
            // Fetch the merge request details from GitLab API
            const mrDetails = await api.MergeRequests.show(projectId, id);
            return {
              id: mrDetails.id,
              title: mrDetails.title,
              description: mrDetails.description,
              number: mrDetails.iid,
              author: mrDetails.author,
              status: mrDetails.state,
            };
          } catch (error) {
            console.error("Error fetching merge request details:", error);
            throw error;
          }
        },
      );

      if (!mrDetails) {
        return {
          message: "Merge request details not found.",
          skipped: true,
        };
      }

      //   if (mrDetails.status !== "opened") {
      //     return { message: "Pull request is not opened.", skipped: true };
      //   }

      const changes = await step.run(
        "Fetch Merge Request Changes",
        async () => {
          try {
            // TODO: Add pagination support for changes if needed
            const changesResults = await api.MergeRequests.showChanges(
              projectId,
              id,
            );
            return changesResults.changes.map((change) => ({
              changes: change.diff,
              fileName: change.new_path,
              previousFilePath: change.old_path,
              status: change.renamed_file
                ? "renamed"
                : change.new_file
                  ? "added"
                  : change.deleted_file
                    ? "deleted"
                    : "modified",
            }));
          } catch (error) {
            console.error("Error fetching merge request changes:", error);
            throw error;
          }
        },
      );

      if (changes.length === 0) {
        return {
          message: "No changes found for the merge request.",
          skipped: true,
        };
      }

      const semanticSearchResults = await step.run(
        "fetch-semantic-search-results",
        async () => {
          let fullPrompt = "";
          const fileMapWithChanges: Record<
            string,
            ReturnType<typeof parseDiff>
          > = {};

          changes.forEach(
            (change) =>
              (fileMapWithChanges[change.fileName] = parseDiff(change.changes)),
          );
          console.log(JSON.stringify(fileMapWithChanges));
          for (const [fileName, parsedDiff] of Object.entries(
            fileMapWithChanges,
          )) {
            const query = buildDiffQuery(
              parsedDiff.flatMap((file) => file.chunks),
            );
            console.log(query);
            if (!query) continue;

            const context = await retrieveContext(fileName, query);
            fullPrompt += reviewPrompt({
              context: context.text,
              diff: query,
            });
            return { fullPrompt };
          }
        },
      );

      // const aiResponse = await step.run(
      //   "generate-mr-description",
      //   async (): Promise<MRDescription> => {
      //     const context = `Merge request Info: ${JSON.stringify(mrDetails)}
      //    \n\n
      //    Changes: ${JSON.stringify(changes)}`;
      //     const { finalOutput } = await run(editorAgent, context);

      //     if (!finalOutput) {
      //       throw new Error("Failed to generate merge request description.");
      //     }

      //     return finalOutput;
      //   },
      // );

      // const postMRDescription = await step.run(
      //   "Post Merge Request Description",
      //   async () => {
      //     try {
      //       const {
      //         IssueLink,
      //         DatabaseChanges,
      //         FunctionalRequirement,
      //         clientChangesRequired,
      //         ReleaseNotes,
      //       } = aiResponse;

      //       // Construct the description in markdown format
      //       let description = "";
      //       if (IssueLink) {
      //         description += `**Issue Link:**\n\n - ${IssueLink}\n\n`;
      //       }
      //       if (DatabaseChanges) {
      //         description += `**Database Changes:**\n\n - ${DatabaseChanges}\n\n`;
      //       }
      //       if (FunctionalRequirement) {
      //         description += `**Functional Requirement:**\n\n - ${FunctionalRequirement}\n\n`;
      //       }
      //       if (clientChangesRequired) {
      //         description += `**General Components Affected:**\n\n - ${clientChangesRequired}\n\n`;
      //       }
      //       if (ReleaseNotes) {
      //         description += `**Release Notes:**\n\n - ${ReleaseNotes}\n\n`;
      //       }

      //       const updatedMR = await api.MergeRequests.edit(projectId, id, {
      //         description: description,
      //       });
      //       return updatedMR;
      //     } catch (error) {
      //       console.error("Error posting merge request description:", error);
      //       throw error;
      //     }
      //   },
      // );
    }
  },
);
