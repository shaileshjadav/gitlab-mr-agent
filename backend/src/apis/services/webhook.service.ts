import { z } from "zod";

import { inngest } from "../../tools/inngest/client.js";

// Only the fields we act on; GitLab sends much more.
const mergeRequestEventSchema = z.object({
  object_kind: z.literal("merge_request"),
  project: z.object({ id: z.number() }),
  object_attributes: z.object({
    iid: z.number(),
    title: z.string().optional(),
    action: z.string().optional(),
    // Present on "update" only when new commits were pushed to the MR's source branch: the previous MR head.
    oldrev: z.string().optional(),
    // The MR head after the update.
    last_commit: z.object({ id: z.string() }).optional(),
  }),
});

// MR actions that get a full review. New commits on an open MR get their open threads checked instead.
function needsReview(action: string | undefined) {
  return action === "open" || action === "reopen";
}

// The GitLab project id a webhook payload belongs to (MR events nest it, push events don't).
export function gitlabPayloadProjectId(payload: unknown) {
  const body = payload as { project?: { id?: unknown }; project_id?: unknown } | undefined;
  const id = body?.project?.id ?? body?.project_id;
  return typeof id === "number" || typeof id === "string" ? String(id) : null;
}

// Turns a verified GitLab webhook payload into Inngest events. Returns what was done, for the response/logs.
// Push events are ignored: a push to an MR's branch also arrives as an MR "update" with oldrev, handled here.
export async function dispatchGitLabEvent(payload: unknown) {
  console.log("Dispatching GitLab event:", payload);
  const mergeRequest = mergeRequestEventSchema.safeParse(payload);
  if (!mergeRequest.success) return "ignored unsupported event";

  const { project, object_attributes: mr } = mergeRequest.data;

  if (needsReview(mr.action)) {
    // Matches the payload gitlab-mr-review expects: object_attributes.id is the MR *iid*.
    await inngest.send({
      name: "gitlab/mergeRequest.review",
      data: {
        event_type: "merge_request",
        object_attributes: { id: String(mr.iid), project_id: String(project.id) },
      },
    });
    return `queued review for !${mr.iid}`;
  }

  if (mr.action === "update" && mr.oldrev && mr.last_commit) {
    await inngest.send({
      name: "gitlab/mergeRequest.update",
      data: {
        project_id: String(project.id),
        iid: mr.iid,
        title: mr.title,
        oldrev: mr.oldrev,
        newrev: mr.last_commit.id,
      },
    });
    return `queued thread check for !${mr.iid}`;
  }

  return `ignored merge_request ${mr.action ?? "event"}`;
}
