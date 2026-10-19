import { run } from "@openai/agents";
import parseDiff from "parse-diff";

import { inngest } from "./../client.js";
import { api } from "../../../util/gitlabApi.js";
import {
  threadResolverAgent,
  type ThreadVerdict,
} from "../../../agents/thread-resolver/agent.js";
import {
  CodeIssuesOutputSchema,
  reviewAgent,
} from "../../../agents/review/agent.js";
import { retrieveContext } from "../../../agents/review/context.js";
import { reviewPrompt } from "../../../agents/review/prompt.js";import { buildDiffQuery, isGenerated } from "../../../diff/hunks.js";

// Keeps one file's content (sent to the model and stored as step output) to a sane size.
const MAX_FILE_CHARS = 30000;

type MergeRequestUpdateEvent = {
  project_id: string;
  iid: number;
  title?: string;
  // MR head before and after the push that triggered the update.
  oldrev: string;
  newrev: string;
};

/**
 * Event:
 *
 *   {
    "name": "gitlab/mergeRequest.update",
    "data": {
      "project_id": "75672520",
      "iid": 116,
      "title": "Add login",
      "oldrev": "e59094b8de0f2f91abbe4760a52d9137260252d8",
      "newrev": "da1560886d4f094c3e6c9ef40349f7d38b5d27d7"
    }
  }
 *
 * Sent when new commits are pushed to an open MR.
 * 1. Checks every open review thread on a file those commits touched: resolves the thread if the new code
 *    addresses it, otherwise replies saying what's missing.
 * 2. Reviews the pushed changes to files with no open thread (e.g. new files) with the review agent.
 */
export const gitlabMRUpdate = inngest.createFunction(
  {
    id: "gitlab-mr-update",
    triggers: { event: "gitlab/mergeRequest.update" },
    // GitLab retries webhooks; handle each new MR head once.
    idempotency: 'event.data.project_id + "-" + string(event.data.iid) + "-" + event.data.newrev',
  },
  async ({ event, step }) => {
    console.log("Received GitLab merge request update:", event.data);
    const { project_id: projectId, iid, title, oldrev, newrev } =
      event.data as MergeRequestUpdateEvent;

    const pushedChanges = await step.run("Fetch Pushed Changes", async () => {
      // Not "straight", so a force-push is diffed from the merge base instead of the old head.
      const comparison = await api.Repositories.compare(projectId, oldrev, newrev);
      return (comparison.diffs ?? []).map((d) => ({
        oldPath: d.old_path,
        newPath: d.new_path,
        added: d.new_file,
        deleted: d.deleted_file,
        diff: d.diff,
      }));
    });

    if (pushedChanges.length === 0) {
      return { message: "The new commits changed no files.", skipped: true };
    }

    const changeFor = (path: string) =>
      pushedChanges.find((c) => c.newPath === path || c.oldPath === path);

    // Unresolved diff threads on a file the push changed; threads elsewhere can't have been addressed by it.
    const threads = await step.run("Fetch Open Threads", async () => {
      const discussions = await api.MergeRequestDiscussions.all(projectId, iid);

      return discussions.flatMap((discussion) => {
        const notes = (discussion.notes ?? []).filter((n) => !n.system);
        const first = notes[0];
        const position = first?.position as
          | { new_path?: string; old_path?: string; new_line?: number | string; old_line?: number | string }
          | undefined;
        if (!first?.resolvable || first.resolved || !position) return [];

        const filePath = position.new_path ?? position.old_path;
        if (!filePath || !changeFor(filePath)) return [];

        return [
          {
            discussionId: discussion.id,
            filePath,
            line: position.new_line ?? position.old_line ?? null,
            notes: notes.map((n) => ({ author: n.author.username, body: n.body })),
          },
        ];
      });
    });

    const threadResults = [];

    if (threads.length > 0) {
      const fileContents = await step.run("Fetch Updated Files", async () => {
        const paths = [...new Set(threads.map((t) => changeFor(t.filePath)!))]
          .filter((c) => !c.deleted)
          .map((c) => c.newPath);

        const entries = await Promise.all(
          paths.map(async (path) => {
            const raw = await api.RepositoryFiles.showRaw(projectId, path, newrev);
            const text = typeof raw === "string" ? raw : await raw.text();
            return [path, text.slice(0, MAX_FILE_CHARS)] as const;
          }),
        );
        return Object.fromEntries(entries) as Record<string, string>;
      });

      for (const thread of threads) {
        const change = changeFor(thread.filePath)!;

        const verdict = await step.run(
          `Check Thread ${thread.discussionId}`,
          async (): Promise<ThreadVerdict> => {
            const content = fileContents[change.newPath];
            const numbered = content
              ? content
                  .split("\n")
                  .map((line, i) => `${i + 1}: ${line}`)
                  .join("\n")
              : "(file deleted in this push)";

            const prompt = `
            Merge Request: !${iid}${title ? ` ${title}` : ""}

            Thread on ${thread.filePath}${thread.line ? ` line ${thread.line} (before the push)` : ""}:
            ${thread.notes.map((n) => `@${n.author}: ${n.body}`).join("\n\n")}

            Diff of ${change.newPath} in this push:
            ${change.diff}

            ${change.newPath} after the push:
            ${numbered}
            `;
            const { finalOutput } = await run(threadResolverAgent, prompt);

            if (!finalOutput) {
              throw new Error(`Failed to check thread ${thread.discussionId}.`);
            }
            return finalOutput;
          },
        );

        await step.run(`Update Thread ${thread.discussionId}`, async () => {
          if (verdict.addressed) {
            await api.MergeRequestDiscussions.resolve(projectId, iid, thread.discussionId, true);
          } else {
            await api.MergeRequestDiscussions.addNote(
              projectId,
              iid,
              thread.discussionId,
              `**Not addressed yet** (as of ${newrev.slice(0, 8)})\n\n${verdict.comment}`,
            );
          }
        });

        threadResults.push({ discussionId: thread.discussionId, resolved: verdict.addressed });
      }
    }

    // Changes no open thread covers (new files, or files nobody commented on) haven't been reviewed yet.
    const threadedChanges = new Set(threads.map((t) => changeFor(t.filePath)));
    const unreviewedChanges = pushedChanges.filter(
      (c) => !c.deleted && !threadedChanges.has(c) && !isGenerated(c.newPath),
    );

    if (unreviewedChanges.length === 0) {
      return { threads: threadResults, reviewed: [] };
    }

    const mrDetails = await step.run("Fetch Merge Request Details", async () => {
      const [mr, project] = await Promise.all([
        api.MergeRequests.show(projectId, iid),
        api.Projects.show(projectId),
      ]);
      return {
        // Each repo has its own collection, named exactly after the repo
        collectionName: project.path as string,
        title: mr.title,
        description: mr.description,
        sourceBranch: mr.source_branch,
        targetBranch: mr.target_branch,
        diffRefs: mr.diff_refs,
      };
    });

    const mrReviews = await step.run(
      "Generate-MR-Review",
      async (): Promise<CodeIssuesOutputSchema> => {
        let context = "";
        for (const change of unreviewedChanges) {
          const query = buildDiffQuery(
            parseDiff(change.diff).flatMap((file) => file.chunks),
          );
          if (!query) continue;

          const retrieved = await retrieveContext(
            mrDetails.collectionName,
            change.newPath,
            query,
          );
          context += reviewPrompt({ context: retrieved.text, diff: query });
        }

        const changes = unreviewedChanges.map((c) => ({
          changes: c.diff,
          fileName: c.newPath,
          previousFilePath: c.oldPath,
          status: c.added ? "added" : "modified",
        }));

        const prompt = `
        Context: ${context}

        Merge Request Info: ${JSON.stringify(mrDetails)}

        Changes (only the commits just pushed to this merge request): ${JSON.stringify(changes)}
        `;
        const { finalOutput } = await run(reviewAgent, prompt);

        if (!finalOutput) {
          throw new Error("Failed to generate merge request review.");
        }
        return finalOutput;
      },
    );

    const posted = await step.run("Post-MR-Review-Discussions", async () => {
      const diffRefs = mrDetails.diffRefs;
      let count = 0;

      for (const issue of mrReviews.issues) {
        const heading = `**${issue.category}** (${issue.severity} severity)`;
        let body = issue.suggestion
          ? `${heading}\n\n${issue.description}\n\n**Suggestion:** ${issue.suggestion}`
          : `${heading}\n\n${issue.description}`;
        if (issue.codeSnippet) {
          body += `\n\n\`\`\`suggestion:-0+0\n${issue.codeSnippet}\n\`\`\``;
        }

        try {
          const change = issue.fileName ? changeFor(issue.fileName) : undefined;
          if (change && issue.lineNumber && diffRefs) {
            await api.MergeRequestDiscussions.create(projectId, iid, body, {
              position: {
                baseSha: diffRefs.base_sha,
                startSha: diffRefs.start_sha,
                headSha: diffRefs.head_sha,
                positionType: "text",
                oldPath: change.oldPath,
                newPath: change.newPath,
                newLine: String(issue.lineNumber),
              },
            });
          } else {
            await api.MergeRequestNotes.create(projectId, iid, body);
          }
          count++;
        } catch (error) {
          console.error(
            `Error posting MR discussion for issue "${issue.description}":`,
            error,
          );
        }
      }

      return count;
    });

    return {
      threads: threadResults,
      reviewed: unreviewedChanges.map((c) => c.newPath),
      issuesPosted: posted,
    };
  },
);
