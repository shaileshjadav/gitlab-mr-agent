export type PromptInput = {
  fileName: string;
  /** " (part 2/3)" for a split file, "" otherwise */
  label: string;
  status: "added" | "deleted" | "modified";
  additions: number;
  deletions: number;
  /** Indexed documentation for this file, already rendered */
  context: string;
  /** The diff text to review */
  diff: string;
};

export function reviewPrompt({
  fileName,
  label,
  status,
  additions,
  deletions,
  context,
  diff,
}: PromptInput): string {
  return [
    "Review this one file from a merge request.",
    "",
    `File: ${fileName}${label} — ${status}, +${additions}/-${deletions}`,
    "",
    "Documentation indexed for this file, for context only — do not review it:",
    context,
    "",
    "Diff — these are the lines to review:",
    "```diff",
    diff,
    "```",
    "",
    "Report only concrete problems: bugs, missing error handling, security issues,",
    "breaking API changes, missing validation. Each one as:",
    "`line reference — problem — suggested fix`. Skip style nits.",
    "If the change looks correct, reply exactly: LGTM",
  ].join("\n");
}
