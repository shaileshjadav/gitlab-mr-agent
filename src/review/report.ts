export type Review = {
  fileName: string;
  label: string;
  body: string;
};

/** Drops the clean files — an empty body or a bare LGTM means nothing to report */
export function findingsOf(reviews: Review[]): Review[] {
  return reviews.filter((r) => r.body && r.body !== "LGTM");
}

export function buildReport(
  findings: Review[],
  promptCount: number,
  fileCount: number,
): string {
  return [
    "# Merge request review",
    "",
    `Reviewed ${promptCount} prompts over ${fileCount} files, ${findings.length} with comments.`,
    "",
    ...findings.map((r) => `## ${r.fileName}${r.label}\n\n${r.body}\n`),
  ].join("\n");
}
