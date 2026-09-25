export type PromptInput = {
  // fileName: string;
  /** " (part 2/3)" for a split file, "" otherwise */
  // label: string;
  // status: "added" | "deleted" | "modified";
  // additions: number;
  // deletions: number;
  /** Indexed documentation for this file, already rendered */
  context: string;
  /** The diff text to review */
  diff: string;
};

export function reviewPrompt({
  // fileName,
  // label,
  // status,
  // additions,
  // deletions,
  context,
  diff,
}: PromptInput): string {
  return `
${context}

Diff:
\`\`\`diff
${diff}
\`\`\``;
}

