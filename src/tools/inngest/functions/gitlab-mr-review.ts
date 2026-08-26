import { inngest } from "./../client.js";
import { api } from "../../../util/gitlabApi.js";
import { run } from "@openai/agents";
import { CodeIssueSchema, reviewAgent } from "../../../agents/review/agent.js";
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
        "Fetch-semantic-search-results",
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

          for (const [fileName, parsedDiff] of Object.entries(
            fileMapWithChanges,
          )) {
            const query = buildDiffQuery(
              parsedDiff.flatMap((file) => file.chunks),
            );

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

      const mrDescription = await step.run(
        "generate-mr-description",
        async (): Promise<string> => {
          const prompt = `
          Context: ${semanticSearchResults?.fullPrompt}
          
          Merge Request Info: ${JSON.stringify(mrDetails)}
          
          Changes: ${JSON.stringify(changes)}
          
          `;
          const { finalOutput } = await run(editorAgent, prompt);

          if (!finalOutput) {
            throw new Error("Failed to generate merge request description.");
          }

          const {
            IssueLink,
            databaseChanges,
            FunctionalRequirement,
            clientChangesRequired,
            ReleaseNotes,
            description: generalDescription,
          } = finalOutput;

          // // Construct the description in markdown format
          let description = "";
          if (IssueLink) {
            description += `**Issue Link:**\n\n - ${IssueLink}\n\n`;
          }
          if (generalDescription) {
            description += `**Issue Link:**\n\n - ${generalDescription}\n\n`;
          }
          if (databaseChanges) {
            description += `**Database Changes:**\n\n - ${databaseChanges}\n\n`;
          }
          if (FunctionalRequirement) {
            description += `**Functional Requirement:**\n\n - ${FunctionalRequirement}\n\n`;
          }
          if (clientChangesRequired) {
            description += `**General Components Affected:**\n\n - ${clientChangesRequired}\n\n`;
          }
          if (ReleaseNotes) {
            description += `**Release Notes:**\n\n - ${ReleaseNotes}\n\n`;
          }

          return description;
        },
      );

      // const postMRDescription = await step.run(
      //   "Post Merge Request Description",
      //   async () => {
      //     try {
      //       const updatedMR = await api.MergeRequests.edit(projectId, id, {
      //         description: mrDescription,
      //       });
      //       return updatedMR;
      //     } catch (error) {
      //       console.error("Error posting merge request description:", error);
      //       throw error;
      //     }
      //   },
      // );

      const generateMRReviews = await step.run(
        "Generate-MR-Review",
        async (): Promise<CodeIssueSchema> => {
          try {
            const prompt = `
            Context: ${semanticSearchResults?.fullPrompt}
            
            Merge Request Info: ${JSON.stringify(mrDetails)}

            Merge Request Description: ${mrDescription}
            
            Changes: ${JSON.stringify(changes)}
          
          `;
            const { finalOutput } = await run(reviewAgent, prompt);

            if (!finalOutput) {
              throw new Error("Failed to generate merge request description.");
            }

            return finalOutput;
          } catch (error) {
            console.log("Error while generating merge request reviews", error);
            throw error;
          }
        },
      );
    }
  },
);
