"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApiError } from "@/lib/api";
import { connectRepositories, type ConnectFailure } from "@/lib/repositories";
import { getAccessToken } from "@/lib/session";

export type SaveResult =
  | { ok: true; failures: ConnectFailure[] }
  | { ok: false; message: string };

// Saves the repositories picked on /repositories/connect; the backend adds a webhook to each.
export async function saveConnectedRepositoriesAction(
  providerRepoIds: string[],
): Promise<SaveResult> {
  const token = await getAccessToken();
  if (!token) redirect("/?callbackUrl=/repositories/connect");

  try {
    const { failures } = await connectRepositories(token, providerRepoIds);
    // The sidebar lives in the /repositories layout, which client navigation doesn't re-render on its own.
    revalidatePath("/repositories", "layout");
    return { ok: true, failures };
  } catch (error) {
    // Already logged by the api interceptor.
    // Server-side problems (e.g. missing config) aren't the user's to fix, so their details stay in the logs.
    // The one-project limit (409) comes with a message meant for the user.
    const message =
      error instanceof ApiError && (error.status ?? 0) >= 500
        ? "Something went wrong. Please try again later."
        : error instanceof ApiError && error.status === 409
          ? error.message
          : "Couldn't save your selection. Please try again.";
    return { ok: false, message };
  }
}
