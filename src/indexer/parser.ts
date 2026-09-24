import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Parser from "tree-sitter";
import { CodeChunker } from "./chunker.js";
import {
  CodeParser,
  LANGUAGE_EXTENSION_MAP,
  type FileExtension,
  type LanguageName,
} from "./codeParser.js";
import { indexChunks, type Chunk, type IndexOptions } from "./upsert.js";
import { pointId } from "./chunk.js";

const REPO_ROOT = path.resolve(process.cwd(), "repo/popconssvc");
const OUT_FILE = path.resolve(process.cwd(), ".index/symbols.json");

/**
 * Dotted file extension -> the undotted extension CodeParser knows. Variants share a grammar:
 * .mjs/.cjs are ES/CommonJS JavaScript, .mts/.cts the same for TypeScript.
 */
const EXT_TO_PARSER: Record<string, FileExtension> = {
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
};

export const SOURCE_EXTS = new Set(Object.keys(EXT_TO_PARSER));

// Directories that never hold first-party source
const SKIP_DIRS = new Set([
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
]);

// Vendored and generated bundles carry no review signal — the three swagger-ui
// files alone are 1.6 MB and account for most of the nodes in the whole repo
const SKIP_FILES = [
  /(^|\/)docs\/api\/swagger-ui/,
  /\.min\.(js|css)$/,
  /-bundle\.js$/,
  // Type declarations are generated or third-party, and hold no implementation to review
  /\.d\.[cm]?ts$/,
];

export type SymbolKind =
  | "module"
  | "function"
  | "generator"
  | "arrow"
  | "class"
  | "method";

export type CodeSymbol = {
  /**
   * Unique key for this record: `path::symbol@line` for a declaration, the bare path for a module.
   * `path::symbol` alone is not unique — a name can be declared in several scopes in one file
   * (three `describe` blocks, or a top-level `const` plus a wrapper in the `module.exports`
   * barrel), so the start line disambiguates.
   */
  id: string;
  /** Repo-relative posix path */
  path: string;
  symbol: string | null;
  kind: SymbolKind;
  /** Enclosing class or object, when the symbol is nested inside one */
  container: string | null;
  /** Reachable from `module.exports` / `exports.x` / an ES `export` */
  exported: boolean;
  is_async: boolean;
  params: string[];
  /** First line of the declaration — cheap, and highly distinctive for retrieval */
  signature: string;
  jsdoc: string | null;
  start_line: number;
  end_line: number;
  loc: number;
  content: string;
};

export type CodeRecord = {
  id: string;
  startLine: number;
  endLine: number;
  code: string;
  label: string;
};

export type ParsedFile = {
  path: string;
  ext: FileExtension;
  // loc: number;
  // startLine: number;
  // endLine: number;
  labels: any[];
  comments: any[];
  // /** Module ids from `require(...)` and `import ... from ...` */
  // imports: string[];
  // /** Names attached to `module.exports` / `exports.x` / an ES `export` */
  // exports: string[];
  // symbols: CodeSymbol[];
  // /** tree-sitter recovered from a syntax error somewhere in this file */
  // has_error: boolean;
};

const FUNCTION_VALUES = new Set(["arrow_function", "function_expression"]);

function isAsync(node: Parser.SyntaxNode): boolean {
  // `async` is an anonymous token, so it shows up in `children` but not `namedChildren`
  return node.children.some((c) => c.type === "async");
}

function paramsOf(fn: Parser.SyntaxNode): string[] {
  // `x => x` has a single unparenthesised `parameter` instead of a `parameters` list
  const single = fn.childForFieldName("parameter");
  if (single) return [single.text];

  const list = fn.childForFieldName("parameters");
  if (!list) return [];
  // Destructured params span several lines in the source; collapse them to stay readable
  return list.namedChildren
    .map((p) => p.text.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const unquote = (s: string) => s.replace(/^["'`]|["'`]$/g, "");

/**
 * The `/** ... *\/` block sitting directly above a declaration. Matched against the source text
 * rather than sibling nodes, because for `const x = () => {}` the comment is a sibling of the
 * enclosing `lexical_declaration`, not of the `variable_declarator` we captured.
 */
function jsdocAbove(source: string, startIndex: number): string | null {
  const before = source.slice(0, startIndex);
  const upToComment = before.replace(/\s*$/, "");
  if (!upToComment.endsWith("*/")) return null;

  // A blank line between comment and code means the comment documents something else
  const gap = before.slice(upToComment.length);
  if ((gap.match(/\n/g) ?? []).length > 1) return null;

  const open = upToComment.lastIndexOf("/**");
  if (open === -1) return null;

  const text = upToComment
    .slice(open)
    .replace(/^\/\*+/, "")
    .replace(/\*+\/$/, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*\s?/, "").trimEnd())
    .join("\n")
    .trim();

  return text || null;
}

/** Names on the module's public surface, so symbols can be flagged as exported */
function collectExports(root: Parser.SyntaxNode): string[] {
  const names = new Set<string>();

  const walk = (node: Parser.SyntaxNode) => {
    if (node.type === "assignment_expression") {
      const left = node.childForFieldName("left")?.text ?? "";
      const right = node.childForFieldName("right");

      if (left === "module.exports") {
        // `module.exports = { getFolder, createFolder }` — the barrel object
        if (right?.type === "object") {
          for (const prop of right.namedChildren) {
            if (prop.type === "shorthand_property_identifier")
              names.add(prop.text);
            else if (prop.type === "pair") {
              const key = prop.childForFieldName("key")?.text;
              if (key) names.add(unquote(key));
            }
          }
        } else if (right?.type === "identifier") {
          names.add(right.text);
        }
      }

      // `exports.foo = ...` and `module.exports.foo = ...`
      const direct = /^(?:module\.)?exports\.([A-Za-z_$][\w$]*)$/.exec(left);
      if (direct) names.add(direct[1]!);
    }

    if (node.type === "export_statement") {
      for (const spec of node.descendantsOfType("export_specifier")) {
        const name = spec.childForFieldName("name")?.text;
        if (name) names.add(name);
      }
      const declName = node
        .childForFieldName("declaration")
        ?.childForFieldName("name")?.text;
      if (declName) names.add(declName);
    }

    for (const child of node.namedChildren) walk(child);
  };

  walk(root);
  return [...names];
}

/** Module ids this file depends on, from both `require()` and ES imports */
function collectImports(root: Parser.SyntaxNode): string[] {
  const ids = new Set<string>();

  const walk = (node: Parser.SyntaxNode) => {
    if (
      node.type === "call_expression" &&
      node.childForFieldName("function")?.text === "require"
    ) {
      const arg = node.childForFieldName("arguments")?.namedChildren[0];
      if (arg?.type === "string") ids.add(unquote(arg.text));
    }

    if (node.type === "import_statement") {
      const source = node.childForFieldName("source")?.text;
      if (source) ids.add(unquote(source));
    }

    for (const child of node.namedChildren) walk(child);
  };

  walk(root);
  return [...ids];
}

/**
 * Declarations worth indexing, one record each. Deliberately stops at a captured function's
 * boundary — nested closures would bury the symbols callers actually search for — but does
 * descend into class bodies to reach their methods.
 */
function collectSymbols(
  filePath: string,
  source: string,
  root: Parser.SyntaxNode,
  exported: Set<string>,
): CodeSymbol[] {
  const symbols: CodeSymbol[] = [];

  const add = (
    node: Parser.SyntaxNode,
    name: string | null | undefined,
    kind: SymbolKind,
    container: string | null,
    fn: Parser.SyntaxNode | null,
  ) => {
    if (!name) return;

    const qualified = container ? `${container}.${name}` : name;
    const startLine = node.startPosition.row + 1;
    const endLine = node.endPosition.row + 1;

    symbols.push({
      id: `${filePath}::${qualified}@${startLine}`,
      path: filePath,
      symbol: qualified,
      kind,
      container,
      exported:
        exported.has(name) || (container ? exported.has(container) : false),
      is_async: fn ? isAsync(fn) : false,
      params: fn ? paramsOf(fn) : [],
      signature: node.text.split(/\r?\n/)[0]!.trim().slice(0, 200),
      jsdoc: jsdocAbove(source, node.startIndex),
      start_line: startLine,
      end_line: endLine,
      loc: endLine - startLine + 1,
      content: node.text,
    });
  };

  const walk = (node: Parser.SyntaxNode, container: string | null) => {
    switch (node.type) {
      case "function_declaration":
      case "generator_function_declaration": {
        const kind =
          node.type === "generator_function_declaration"
            ? "generator"
            : "function";
        add(node, node.childForFieldName("name")?.text, kind, container, node);
        return; // don't descend — inner closures are noise
      }

      case "class_declaration":
      case "class": {
        const name = node.childForFieldName("name")?.text ?? null;
        add(node, name, "class", container, null);
        // Methods are the useful granularity, so keep going into the body
        const body = node.childForFieldName("body");
        if (body) for (const child of body.namedChildren) walk(child, name);
        return;
      }

      case "method_definition": {
        add(
          node,
          node.childForFieldName("name")?.text,
          "method",
          container,
          node,
        );
        return;
      }

      case "variable_declarator": {
        const value = node.childForFieldName("value");
        if (value && FUNCTION_VALUES.has(value.type)) {
          const kind = value.type === "arrow_function" ? "arrow" : "function";
          // Span the whole `const foo = ...` so the record reads as a declaration
          const decl =
            node.parent?.type === "lexical_declaration" ? node.parent : node;
          add(
            decl,
            node.childForFieldName("name")?.text,
            kind,
            container,
            value,
          );
          return;
        }
        break;
      }

      case "assignment_expression": {
        const right = node.childForFieldName("right");
        if (right && FUNCTION_VALUES.has(right.type)) {
          // `exports.foo = ...`, `Service.prototype.bar = ...`, `obj.baz = ...`
          const name = (node.childForFieldName("left")?.text ?? "")
            .split(".")
            .pop();
          const kind = right.type === "arrow_function" ? "arrow" : "function";
          add(node, name, kind, container, right);
          return;
        }
        break;
      }

      case "pair": {
        const value = node.childForFieldName("value");
        if (value && FUNCTION_VALUES.has(value.type)) {
          const key = node.childForFieldName("key")?.text;
          const kind = value.type === "arrow_function" ? "arrow" : "function";
          add(node, key && unquote(key), kind, container, value);
          return;
        }
        break;
      }
    }

    for (const child of node.namedChildren) walk(child, container);
  };

  walk(root, null);
  return symbols;
}

/** An outline of the file, so a module record retrieves without carrying the whole source */
// function moduleRecord(file: ParsedFile): CodeSymbol {
//   const outline = file.symbols
//     .map(
//       (s) =>
//         `${s.kind} ${s.symbol}(${s.params.join(", ")})${s.exported ? " [exported]" : ""}`,
//     )
//     .join("\n");

//   return {
//     id: file.path,
//     path: file.path,
//     symbol: null,
//     kind: "module",
//     container: null,
//     exported: file.exports.length > 0,
//     is_async: false,
//     params: [],
//     signature: file.path,
//     jsdoc: null,
//     start_line: 1,
//     end_line: file.loc,
//     loc: file.loc,
//     content: [
//       `File: ${file.path}`,
//       `Lines: ${file.loc}`,
//       "",
//       `Requires: ${file.imports.join(", ") || "none"}`,
//       `Exports: ${file.exports.join(", ") || "none"}`,
//       "",
//       "Declarations:",
//       outline || "none",
//     ].join("\n"),
//   };
// }

export function parseSource(filePath: string, source: string): ParsedFile {
  const rawExt = path.extname(filePath);
  if (!SOURCE_EXTS.has(rawExt)) {
    throw new Error(`unsupported source file extension: ${rawExt}`);
  }
  const ext = EXT_TO_PARSER[rawExt]!;

  const parser = new CodeParser([ext]);
  const root = parser.parseCode(source, ext);
  if (!root) {
    throw new Error(`no grammar loaded for ${ext}, cannot parse ${filePath}`);
  }
  const labels = parser.extractPointsOfInterest(root, ext);
  const comments = parser.extractComments(root, ext);

  const parseLabels = labels.map((l) => ({
    id: `${filePath}::${l.label}@${l.node.startPosition.row + 1}`,
    startLine: l.node.startPosition.row + 1,
    endLine: l.node.endPosition.row + 1,
    code: source.slice(l.node.startIndex, l.node.endIndex),
    label: l.label,
  }));

  const parseComments = comments.map((c) => ({
    id: `${filePath}::comment@${c.node.startPosition.row + 1}`,
    startLine: c.node.startPosition.row + 1,
    endLine: c.node.endPosition.row + 1,
    code: source.slice(c.node.startIndex, c.node.endIndex),
  }));

  return {
    path: filePath,
    ext,
    labels: parseLabels,
    comments: parseComments,
  };
}

/** Every source file under `root`, as repo-relative posix paths */
export async function sourceFiles(root: string = REPO_ROOT): Promise<string[]> {
  const found: string[] = [];

  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await walk(abs);
        continue;
      }
      if (!SOURCE_EXTS.has(path.extname(entry.name))) continue;

      const rel = path.relative(root, abs).split(path.sep).join("/");
      if (SKIP_FILES.some((re) => re.test(rel))) continue;

      found.push(rel);
    }
  };

  await walk(root);
  return found.sort();
}

export async function parseRepo(
  root: string = REPO_ROOT,
): Promise<ParsedFile[]> {
  const files = await sourceFiles(root);

  return Promise.all(
    files.map(async (rel) =>
      parseSource(rel, await readFile(path.join(root, rel), "utf8")),
    ),
  );
}

export async function indexCodeSymbols(
  filePath: string = OUT_FILE,
  options: IndexOptions = {},
) {
  const raw = await readFile(filePath, "utf8").catch(() => null);
  if (raw === null) {
    throw new Error(
      `${path.relative(process.cwd(), filePath)} not found — run \`npm run parse\` first`,
    );
  }

  const records: any = JSON.parse(raw);
  if (records.length === 0) {
    throw new Error(
      `no records in ${path.relative(process.cwd(), filePath)} — run \`npm run parse\` first`,
    );
  }

  const chunks: Chunk[] = records.flatMap((item: ParsedFile) => {
    const chunker = new CodeChunker(item.ext);

    return item.labels.flatMap((label) => {
      const parts = Object.values(chunker.chunk(label.code, 2000)).filter(
        (text) => text.trim().length > 0,
      );

      return parts.map((text, index) => ({
        id: pointId(`${label.id}#${index}`),
        text: `${item.path}::${label.label}\n\n${text}`,
        payload: {
          target_path: item.path,
          page_type: "code_symbol",
          title: label.label,
          path: item.path,
          kind: label.label,
          language: item.ext,
          start_line: label.startLine,
          end_line: label.endLine,
          chunk_index: index,
          chunk_count: parts.length,
          content: text,
        },
      }));
    });
  });

  // const byKind: Record<string, number> = {};

  // for (const r of records) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;

  // console.log(
  //   `${records.length} records -> ${chunks.length} chunks ` +
  //     `(${Object.entries(byKind)
  //       .sort((a, b) => b[1] - a[1])
  //       .map(([k, v]) => `${k} ${v}`)
  //       .join(", ")})`,
  // );
  // console.log("chunks", chunks);
  console.log(`${records.length} files -> ${chunks.length} chunks`);
  // One call, not one per file: with `reset` each call would drop the collection again
  await indexChunks(chunks, "code chunks", options);
}
/** Flat, embed-ready records: one per file plus one per declaration */
// export function toRecords(files: ParsedFile[]): CodeSymbol[] {
//   return files.flatMap((file) => [moduleRecord(file), ...file.symbols]);
// }

// `npm run parse` runs this file directly
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const files = await parseRepo();

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(files, null, 2), "utf8");
  await indexCodeSymbols(OUT_FILE, {
    reset: process.argv.includes("--reset"),
  });
}
