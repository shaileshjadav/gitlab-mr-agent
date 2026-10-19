import { inngest } from "./../client.js";
import { api } from "../../../util/gitlabApi.js";
import { run } from "@openai/agents";
import {
  CodeIssuesOutputSchema,
  reviewAgent,
} from "../../../agents/review/agent.js";
import { editorAgent, MRDescription } from "../../../agents/editor/agent.js";
import parseDiff from "parse-diff";
import { buildDiffQuery } from "../../../diff/hunks.js";
import { retrieveContext } from "../../../agents/review/context.js";
import { reviewPrompt } from "../../../agents/review/prompt.js";import { findRepositoryByProviderId } from "../../../apis/models/repository.model.js";
import {
  completeMergeRequestReview,
  countMergeRequestsThisMonth,
  setMergeRequestReviewStatus,
  startMergeRequestReview,
} from "../../../apis/models/merge-request.model.js";
import { MAX_REVIEWS_PER_MONTH } from "../../../config/constant.js";

/**
 * Event:
 * 
 *   {
    "name": "gitlab/mergeRequest.review",
    "data": {
      "event_type":"merge_request",
      "object_attributes":{
        "id":"116",
        "project_id":"75672520"
      }
    },
    "user": {}
  }
 */
export const gitlabMRReview = inngest.createFunction(
  {
    id: "gitlab-mr-review",
    triggers: { event: "gitlab/mergeRequest.review" },
    // Runs once retries are exhausted, so the MR never stays stuck "in_progress".
    onFailure: async ({ event }) => {
      const attributes = event.data.event.data?.object_attributes;
      if (attributes?.id && attributes?.project_id) {
        await setMergeRequestReviewStatus(
          "gitlab",
          String(attributes.project_id),
          Number(attributes.id),
          "failed",
        );
      }
    },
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
            const [mrDetails, project] = await Promise.all([
              api.MergeRequests.show(projectId, id),
              api.Projects.show(projectId),
            ]);
            return {
              id: mrDetails.id,
              // Each repo has its own collection, named exactly after the repo
              collectionName: project.path as string,
              title: mrDetails.title,
              description: mrDetails.description,
              number: mrDetails.iid,
              author: mrDetails.author,
              status: mrDetails.state,
              webUrl: mrDetails.web_url,
              sourceBranch: mrDetails.source_branch,
              targetBranch: mrDetails.target_branch,
              diffRefs: mrDetails.diff_refs,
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

      // const limitReached = await step.run(
      //   "Check Monthly Review Limit",
      //   async () =>
      //     (await countMergeRequestsThisMonth("gitlab", String(projectId))) >=
      //     MAX_REVIEWS_PER_MONTH,
      // );

      // if (limitReached) {
      //   const message = `Monthly review limit of ${MAX_REVIEWS_PER_MONTH} merge requests reached for project ${projectId}; skipped MR !${mrDetails.number}.`;
      //   console.warn(message);
      //   return { message, skipped: true };
      // }

      // Null when the project isn't a connected repository (e.g. a manually sent event); nothing is stored then.
      const mergeRequestId = await step.run("Save Merge Request", async () => {
        const repository = await findRepositoryByProviderId(
          "gitlab",
          String(projectId),
        );
        if (!repository) return null;

        const mergeRequest = await startMergeRequestReview(repository.id, {
          iid: mrDetails.number,
          title: mrDetails.title,
          webUrl: mrDetails.webUrl,
          authorUsername:
            (mrDetails.author as { username?: string } | null)?.username ??
            null,
          sourceBranch: mrDetails.sourceBranch,
          targetBranch: mrDetails.targetBranch,
          state: mrDetails.status,
          headSha: mrDetails.diffRefs?.head_sha ?? null,
        });
        return mergeRequest.id;
      });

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
        if (mergeRequestId) {
          await step.run("Save Review Threads", () =>
            completeMergeRequestReview(mergeRequestId, []),
          );
        }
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

            const context = await retrieveContext(
              mrDetails.collectionName,
              fileName,
              query,
            );
            fullPrompt += reviewPrompt({
              context: context.text,
              diff: query,
            });
            return { fullPrompt };
          }
        },
      );

      const mrDescription = await step.run(
        "Generate-mr-description",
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

          const sections: string[] = [];

          if (IssueLink) sections.push(`## Issue Link\n- ${IssueLink}`);

          if (generalDescription)
            sections.push(`## Description\n - ${generalDescription}`);

          if (databaseChanges?.length)
            sections.push(
              `## DB Changes\n${databaseChanges.map((change) => `- ${change}`).join("\n")}`,
            );

          if (FunctionalRequirement?.length)
            sections.push(
              `## Functional Requirement\n${FunctionalRequirement.map((requirement) => `- ${requirement}`).join("\n")}`,
            );

          if (clientChangesRequired?.length)
            sections.push(
              `## List of General Components affected\n${clientChangesRequired.map((change) => `- ${change}`).join("\n")}`,
            );

          if (ReleaseNotes?.length)
            sections.push(
              `## Release notes\n${ReleaseNotes.map((note) => `- ${note}`).join("\n")}`,
            );

          return sections.join("\n\n");
        },
      );

      const postMRDescription = await step.run(
        "Post Merge Request Description",
        async () => {
          try {
            const updatedMR = await api.MergeRequests.edit(projectId, id, {
              description: mrDescription,
            });
            return updatedMR;
          } catch (error) {
            console.error("Error posting merge request description:", error);
            throw error;
          }
        },
      );

      const mrReviews = await step.run(
        "Generate-MR-Review",
        async (): Promise<CodeIssuesOutputSchema> => {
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

      if (mergeRequestId) {
        await step.run("Save Review Threads", () =>
          completeMergeRequestReview(
            mergeRequestId,
            mrReviews.issues.map((issue) => ({
              category: issue.category,
              severity: issue.severity,
              filePath: issue.fileName,
              // The model sometimes returns fractional or negative lines; keep only usable ones.
              lineNumber:
                issue.lineNumber &&
                Number.isInteger(issue.lineNumber) &&
                issue.lineNumber > 0
                  ? issue.lineNumber
                  : null,
              description: issue.description,
              suggestion: issue.suggestion ?? null,
            })),
          ),
        );
      }

      const postMrReviews = await step.run(
        "Post-MR-Review-Discussions",
        async () => {
          const diffRefs = mrDetails.diffRefs;
          const results = [];

          for (const issue of mrReviews.issues) {
            const heading = `**${issue.category}** (${issue.severity} severity)`;
            let body = issue.suggestion
              ? `${heading}\n\n${issue.description}\n\n**Suggestion:** ${issue.suggestion}`
              : `${heading}\n\n${issue.description}`;
            if (issue.codeSnippet) {
              body += `\n\n\`\`\`suggestion:-0+0\n${issue.codeSnippet}\n\`\`\``;
            }

            try {
              if (issue.fileName && issue.lineNumber && diffRefs) {
                const change = changes.find(
                  (c) => c.fileName === issue.fileName,
                );

                const discussion = await api.MergeRequestDiscussions.create(
                  projectId,
                  id,
                  body,
                  {
                    position: {
                      baseSha: diffRefs.base_sha,
                      startSha: diffRefs.start_sha,
                      headSha: diffRefs.head_sha,
                      positionType: "text",
                      oldPath: change?.previousFilePath ?? issue.fileName,
                      newPath: issue.fileName,
                      newLine: String(issue.lineNumber),
                    },
                  },
                );
                results.push(discussion);
              } else {
                const note = await api.MergeRequestNotes.create(
                  projectId,
                  id,
                  body,
                );
                results.push(note);
              }
            } catch (error) {
              console.error(
                `Error posting MR discussion for issue "${issue.description}":`,
                error,
              );
            }
          }

          return results;
        },
      );

      // Trigger a mr-indexing event to index the MR changes after the review is completed
      await step.sendEvent("gitlab-mr-indexing", {
        name: "gitlab/mergeRequest.indexing",
        data: {
          event_type: "merge_request",
          object_attributes: {
            id,
            project_id: projectId,
          },
        },
      });

      return postMrReviews;
    }
  },
);
