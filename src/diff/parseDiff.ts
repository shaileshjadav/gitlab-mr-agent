import { readFile } from "node:fs/promises";
import { parsePatch, formatPatch, type StructuredPatch, type StructuredPatchHunk } from "diff";

// A whole 145-file diff is ~450k tokens, so the model gets it one bounded piece at a time
const CHUNK_TOKEN_BUDGET = 6000;
const CHARS_PER_TOKEN = 4;
const CHUNK_CHAR_BUDGET = CHUNK_TOKEN_BUDGET * CHARS_PER_TOKEN;

// Machine-generated files carry no review signal but dominate the byte count
const SKIP_PATTERNS = [
    /(^|\/)package-lock\.json$/,
    /(^|\/)yarn\.lock$/,
    /(^|\/)pnpm-lock\.yaml$/,
    /(^|\/)dist\//,
    /(^|\/)build\//,
    /\.min\.(js|css)$/,
    /(^|\/)docs\/api\/swagger-ui/,
];

export type DiffHunk = StructuredPatchHunk & {
    /** Trailing text of the `@@ ... @@` header — git's guess at the enclosing declaration */
    section?: string;
    /** Function/class name resolved from the section or the hunk body, when one is recognizable */
    symbol?: string;
};

export type DiffFile = {
    path: string;
    oldPath: string;
    /** `path::symbol` for the first recognizable symbol, otherwise just `path` */
    targetPath: string;
    /** One entry per distinct symbol touched in this file, in hunk order */
    targetPaths: string[];
    status: "added" | "deleted" | "modified";
    additions: number;
    deletions: number;
    hunks: DiffHunk[];
    patch: StructuredPatch;
};

export type DiffChunk = {
    path: string;
    targetPath: string;
    targetPaths: string[];
    status: DiffFile["status"];
    part: number;
    partCount: number;
    additions: number;
    deletions: number;
    /** Unified diff text for just this slice of hunks, ready to drop into a prompt */
    text: string;
};

function cleanPath(p: string | undefined) {
    const raw = (p ?? "").trim();
    if (raw === "/dev/null" || raw === "dev/null") return "/dev/null";
    return raw.replace(/^[ab]\//, "");
}

function countLines(hunks: StructuredPatchHunk[]) {
    let additions = 0;
    let deletions = 0;
    for (const hunk of hunks) {
        for (const line of hunk.lines) {
            if (line.startsWith("+")) additions++;
            else if (line.startsWith("-")) deletions++;
        }
    }
    return { additions, deletions };
}

// Prose and DDL trip the declaration patterns on things that aren't symbols
// ("::s" out of a markdown sentence, "::array_agg" out of a CREATE VIEW)
const CODE_FILE = /\.(js|jsx|mjs|cjs|ts|tsx|py|go|java|rb|php|cs|kt|swift|rs)$/i;

const NOT_A_NAME = new Set([
    "if", "for", "while", "switch", "catch", "return", "else", "do", "try", "typeof",
    "await", "new", "function", "class", "case", "delete", "in", "of", "with",
]);

// First match wins, so the specific declaration forms come before the loose fallbacks
const SYMBOL_PATTERNS = [
    /\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/,              // function foo / async function* foo
    /\bclass\s+([A-Za-z_$][\w$]*)/,                                     // class Foo
    /\bdef\s+([A-Za-z_$][\w$]*)/,                                       // python def foo
    /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)/,                     // go func (r T) Foo
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>)/,
    /\b(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=/,                   // exports.foo = ...
    /([A-Za-z_$][\w$]*)\s*[:=]\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?:=>|\{))/, // foo: async (req, res) =>
    /^[\s+-]*(?:(?:public|private|protected|static|readonly|async|get|set)\s+)*\*?\s*([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*\{?\s*$/, // method shorthand
];

function symbolFrom(line: string) {
    const text = line.replace(/^[+\- ]/, "");
    for (const re of SYMBOL_PATTERNS) {
        const name = re.exec(text)?.[1];
        if (name && !NOT_A_NAME.has(name)) return name;
    }
    return undefined;
}

/** Changed lines first — a hunk's own edits describe it better than its trailing context does */
function symbolFromLines(lines: string[]) {
    const changed = lines.filter((l) => l.startsWith("+") || l.startsWith("-"));
    for (const line of [...changed, ...lines]) {
        const name = symbolFrom(line);
        if (name) return name;
    }
    return undefined;
}

/**
 * jsdiff throws away the text after the closing `@@`, which is exactly the enclosing
 * declaration git already worked out. Recover it from the raw diff, keyed by the line
 * numbers so a hunk parsePatch rejected can't shift every later heading by one.
 */
function sectionHeadings(text: string) {
    const out: { oldStart: number; newStart: number; heading: string }[] = [];

    for (const line of text.split(/\r?\n/)) {
        const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
        if (!m) continue;

        const oldLines = m[2] === undefined ? 1 : Number(m[2]);
        const newLines = m[4] === undefined ? 1 : Number(m[4]);
        // Match parsePatch's zero-length quirk so the keys line up
        out.push({
            oldStart: Number(m[1]) + (oldLines === 0 ? 1 : 0),
            newStart: Number(m[3]) + (newLines === 0 ? 1 : 0),
            heading: m[5]!.trim(),
        });
    }

    let cursor = 0;
    return (hunk: StructuredPatchHunk) => {
        for (let i = cursor; i < out.length; i++) {
            const entry = out[i]!;
            if (entry.oldStart === hunk.oldStart && entry.newStart === hunk.newStart) {
                cursor = i + 1;
                return entry.heading;
            }
        }
        return "";
    };
}

/** `src/utils/userMiddleware.js::getOrganizationsOfUser`, or just the path when no symbol is found */
export function targetPath(path: string, symbol: string | undefined) {
    return symbol ? `${path}::${symbol}` : path;
}

function targetPathsOf(path: string, hunks: DiffHunk[]) {
    const seen = new Set<string>();
    for (const hunk of hunks) {
        if (hunk.symbol) seen.add(targetPath(path, hunk.symbol));
    }
    return seen.size > 0 ? [...seen] : [path];
}

export function parseDiffText(text: string): DiffFile[] {
    const headingFor = sectionHeadings(text);

    return parsePatch(text).map((patch) => {
        const oldPath = cleanPath(patch.oldFileName);
        const newPath = cleanPath(patch.newFileName);
        const { additions, deletions } = countLines(patch.hunks);
        const path = newPath === "/dev/null" ? oldPath : newPath;

        const isCode = CODE_FILE.test(path);

        const hunks: DiffHunk[] = patch.hunks.map((hunk) => {
            const section = headingFor(hunk);
            return {
                ...hunk,
                section,
                symbol: isCode
                    ? (symbolFrom(section) ?? symbolFromLines(hunk.lines))
                    : undefined,
            };
        });

        const targetPaths = targetPathsOf(path, hunks);

        return {
            path,
            oldPath,
            targetPath: targetPaths[0]!,
            targetPaths,
            status:
                oldPath === "/dev/null" ? "added" : newPath === "/dev/null" ? "deleted" : "modified",
            additions,
            deletions,
            hunks,
            patch,
        };
    });
}

export function isReviewable(file: DiffFile) {
    return !SKIP_PATTERNS.some((re) => re.test(file.path)) && file.hunks.length > 0;
}

// Rebuild a unified diff containing only the given hunks, so each chunk stays valid patch text
function renderHunks(file: DiffFile, hunks: StructuredPatchHunk[]) {
    return formatPatch({ ...file.patch, hunks });
}

function hunkSize(hunk: StructuredPatchHunk) {
    return hunk.lines.join("\n").length;
}

/**
 * Cut one oversized hunk into several valid hunks at line boundaries, recomputing the
 * @@ headers as it goes. Whole-file additions arrive as a single huge hunk, which would
 * otherwise blow the budget on its own.
 */
function splitHunk(hunk: DiffHunk): DiffHunk[] {
    if (hunkSize(hunk) <= CHUNK_CHAR_BUDGET) return [hunk];

    const out: DiffHunk[] = [];
    let lines: string[] = [];
    let size = 0;
    let oldStart = hunk.oldStart;
    let newStart = hunk.newStart;
    let oldLines = 0;
    let newLines = 0;

    const flush = () => {
        if (lines.length === 0) return;
        // A piece that declares its own function is better labelled by that than by
        // the parent's heading, which only ever described the start of the hunk
        out.push({
            oldStart,
            oldLines,
            newStart,
            newLines,
            lines,
            section: hunk.section,
            // Only re-derive where the parent already resolved one, so this stays off
            // the file types symbol extraction is not trusted on
            symbol: hunk.symbol
                ? (out.length === 0 ? hunk.symbol : (symbolFromLines(lines) ?? hunk.symbol))
                : undefined,
        });
        oldStart += oldLines;
        newStart += newLines;
        lines = [];
        size = 0;
        oldLines = 0;
        newLines = 0;
    };

    for (const line of hunk.lines) {
        if (size + line.length > CHUNK_CHAR_BUDGET && lines.length > 0) flush();

        lines.push(line);
        size += line.length + 1;

        const marker = line[0];
        if (marker === "+") newLines++;
        else if (marker === "-") oldLines++;
        else if (marker !== "\\") {
            // context line, counts against both sides (an empty line is context too)
            oldLines++;
            newLines++;
        }
    }
    flush();

    return out;
}

/**
 * One chunk per file, splitting further at hunk boundaries when a file is too large,
 * and inside a hunk when a single hunk is itself over budget.
 */
export function chunkFile(file: DiffFile): DiffChunk[] {
    const hunks = file.hunks.flatMap(splitHunk);
    const groups: DiffHunk[][] = [];
    let current: DiffHunk[] = [];
    let size = 0;

    for (const hunk of hunks) {
        const thisSize = hunkSize(hunk);
        if (current.length > 0 && size + thisSize > CHUNK_CHAR_BUDGET) {
            groups.push(current);
            current = [];
            size = 0;
        }
        current.push(hunk);
        size += thisSize;
    }
    if (current.length > 0) groups.push(current);

    return groups.map((hunks, i) => {
        const { additions, deletions } = countLines(hunks);
        const targetPaths = targetPathsOf(file.path, hunks);
        return {
            path: file.path,
            targetPath: targetPaths[0]!,
            targetPaths,
            status: file.status,
            part: i + 1,
            partCount: groups.length,
            additions,
            deletions,
            text: renderHunks(file, hunks),
        };
    });
}

export async function loadDiffChunks(filePath: string) {
    const text = await readFile(filePath, "utf8");
    const all = parseDiffText(text);
    const reviewable = all.filter(isReviewable);
    const skipped = all.filter((f) => !isReviewable(f)).map((f) => f.path);

    return {
        files: reviewable,
        skipped,
        chunks: reviewable.flatMap(chunkFile),
    };
}

/** Compact overview of the whole change set, cheap enough to include in every prompt */
export function summarize(files: DiffFile[]) {
    const lines = files
        .map((f) => `${f.status.padEnd(8)} +${f.additions}/-${f.deletions}  ${f.path}`)
        .sort();
    const total = files.reduce(
        (acc, f) => ({ a: acc.a + f.additions, d: acc.d + f.deletions }),
        { a: 0, d: 0 }
    );
    return `${files.length} files changed, +${total.a}/-${total.d}\n\n${lines.join("\n")}`;
}