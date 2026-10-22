import path from "node:path";

import type { FileExtension } from "../indexer/codeParser.js";

// ---- GitLab ----

// GitLab roles: Guest 10, Planner 15, Reporter 20, Developer 30, Maintainer 40, Owner 50.
// Maintainer, because connecting a repo adds a webhook and the review bot, which lower roles can't do.
export const MIN_ACCESS_LEVEL = 40;
// Developer is the lowest role that can both comment on and edit a merge request.
export const BOT_ACCESS_LEVEL = 30;
// Safety cap so one huge account can't make sign-in hang: 20 pages × 100 = 2,000 projects.
export const MAX_PROJECT_PAGES = 20;
// Page requests in flight at once, to stay well within GitLab rate limits.
export const PAGE_CONCURRENCY = 5;
// Webhook requests to GitLab in flight at once.
export const HOOK_CONCURRENCY = 5;

// ---- Merge request reviews ----

// Merge requests reviewed per repository per calendar month (UTC), matching the Free plan.
export const MAX_REVIEWS_PER_MONTH = 5;

// ---- Repository indexing (Inngest) ----

// Files per step: each step's output is persisted by Inngest, so keep batches small enough
// that a failure only retries a slice of the repo, and only counts (never file content) are returned
export const FILES_PER_STEP = 25;
export const BLOB_CONCURRENCY = 5;

// ---- Indexer ----

export const CHUNK_SIZE = 2000; // characters, roughly 500 tokens
export const CHUNK_OVERLAP = 200;
// Chunks embedded and upserted to Qdrant per request.
export const BATCH_SIZE = 16;

// Local checkouts for `npm run parse -- <name>`; <name> resolves against this folder
export const REPOS_DIR = path.resolve(process.cwd(), "repo");
export const REPO_ROOT = path.join(REPOS_DIR, "popconssvc");
export const SYMBOLS_PATH = path.resolve(process.cwd(), ".index/symbols.json");

/**
 * Dotted file extension -> the undotted extension CodeParser knows. Variants share a grammar:
 * .mjs/.cjs are ES/CommonJS JavaScript, .mts/.cts the same for TypeScript. Headers (.h) go to
 * the C++ grammar: it parses nearly all C, while C++ headers fail under the C grammar.
 */
export const EXT_TO_PARSER: Record<string, FileExtension> = {
  ".js": "js",
  ".mjs": "js",
  ".cjs": "js",
  ".jsx": "jsx",
  ".ts": "ts",
  ".mts": "ts",
  ".cts": "ts",
  ".tsx": "tsx",
  ".py": "py",
  ".php": "php",
  ".rb": "rb",
  ".go": "go",
  ".css": "css",
  ".java": "java",
  ".cpp": "cpp",
  ".cc": "cpp",
  ".cxx": "cpp",
  ".hpp": "cpp",
  ".hh": "cpp",
  ".hxx": "cpp",
  ".h": "cpp",
  ".c": "c",
  ".sql": "sql",
};

export const SOURCE_EXTS = new Set(Object.keys(EXT_TO_PARSER));

// Directories that never hold first-party source
export const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "coverage",
  "dist",
  "build",
  ".husky",
  ".vscode",
  // Python virtualenvs and caches
  "venv",
  ".venv",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  // Go modules and Composer/Bundler dependencies
  "vendor",
  // Maven/Gradle build output and caches
  "target",
  ".gradle",
]);

// Vendored and generated bundles carry no review signal — the three swagger-ui
// files alone are 1.6 MB and account for most of the nodes in the whole repo
export const SKIP_FILES = [
  /(^|\/)docs\/api\/swagger-ui/,
  /\.min\.(js|css)$/,
  /-bundle\.js$/,
  // Type declarations are generated or third-party, and hold no implementation to review
  /\.d\.[cm]?ts$/,
];

// ---- Diff ----

// Machine-generated files carry no review signal but dominate the byte count
export const SKIP_PATTERNS = [
  /(^|\/)package-lock\.json$/,
  /(^|\/)yarn\.lock$/,
  /(^|\/)pnpm-lock\.yaml$/,
  /\.min\.(js|css)$/,
  /(^|\/)(dist|build)\//,
];

export const DIFF_CHAR_BUDGET = 24_000; // ~6k tokens of diff per call

// ---- Vector search ----

export const PAGE_TYPES = [
  "onboarding",
  "infra_page",
  "architecture_diagram",
  "repo_overview",
  "layer_page",
  "module_page",
  "file_page",
  "symbol_spotlight",
  "api_contract",
] as const;
