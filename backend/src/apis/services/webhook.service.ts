import { z } from "zod";

import { inngest } from "../../tools/inngest/client.js";

// Only the fields we act on; GitLab sends much more.
const mergeRequestEventSchema = z.object({
  object_kind: z.literal("merge_request"),
  project: z.object({ id: z.number() }),
  object_attributes: z.object({
    iid: z.number(),
    action: z.string().optional(),
    // Present on "update" only when new commits were pushed to the MR's source branch.
    oldrev: z.string().optional(),
  }),
});

const pushEventSchema = z.object({
  object_kind: z.literal("push"),
  project_id: z.number(),
  ref: z.string(),
  before: z.string(),
  after: z.string(),
  checkout_sha: z.string().nullish(),
  total_commits_count: z.number().optional(),
});

// MR actions that mean there is new code to review.
function needsReview(action: string | undefined, oldrev: string | undefined) {
  return action === "open" || action === "reopen" || (action === "update" && !!oldrev);
}

// The GitLab project id a webhook payload belongs to (MR events nest it, push events don't).
export function gitlabPayloadProjectId(payload: unknown) {
  const body = payload as { project?: { id?: unknown }; project_id?: unknown } | undefined;
  const id = body?.project?.id ?? body?.project_id;
  return typeof id === "number" || typeof id === "string" ? String(id) : null;
}

// Turns a verified GitLab webhook payload into Inngest events. Returns what was done, for the response/logs.
export async function dispatchGitLabEvent(payload: unknown) {
  const mergeRequest = mergeRequestEventSchema.safeParse(payload);
  if (mergeRequest.success) {
    const { project, object_attributes: mr } = mergeRequest.data;
    if (!needsReview(mr.action, mr.oldrev)) return `ignored merge_request ${mr.action ?? "event"}`;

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

  const push = pushEventSchema.safeParse(payload);
  if (push.success) {
    await inngest.send({ name: "gitlab/push.received", data: push.data });
    return `queued push to ${push.data.ref}`;
  }

  return "ignored unsupported event";
}
