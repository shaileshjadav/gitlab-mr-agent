/**
 * TypeScript port of CodeParser.
 *
 * Setup:
 *
 *   npm install tree-sitter tree-sitter-python tree-sitter-javascript \
 *               tree-sitter-typescript tree-sitter-php tree-sitter-ruby \
 *               tree-sitter-go tree-sitter-css tree-sitter-java \
 *               tree-sitter-cpp tree-sitter-c
 *
 * If a language's package isn't installed, that language is simply
 * unavailable (see loadLanguage) rather than triggering a git clone.
 *
 * SQL has no grammar package: the npm ones need Python and a C toolchain to build, so it uses
 * the bundled sqlParser.ts, which emits a tree-sitter-style tree.
 */

import { createRequire } from "node:module";
import Parser from "tree-sitter";
import { parse as parseSql } from "./sqlParser.js";

// This project runs as ESM ("type": "module" in package.json), where `require` doesn't
// exist as a global — but the tree-sitter grammar packages are CJS, so still need it.
const require = createRequire(import.meta.url);

export type FileExtension =
  | "py"
  | "js"
  | "jsx"
  | "css"
  | "ts"
  | "tsx"
  | "php"
  | "rb"
  | "go"
  | "java"
  | "cpp"
  | "c"
  | "sql";

export type LanguageName =
  | "python"
  | "javascript"
  | "typescript"
  | "tsx"
  | "css"
  | "php"
  | "ruby"
  | "go"
  | "java"
  | "cpp"
  | "c"
  | "sql";

export const LANGUAGE_EXTENSION_MAP: Record<FileExtension, LanguageName> = {
  py: "python",
  js: "javascript",
  jsx: "javascript",
  css: "css",
  ts: "typescript",
  tsx: "tsx",
  php: "php",
  rb: "ruby",
  go: "go",
  java: "java",
  cpp: "cpp",
  c: "c",
  sql: "sql",
};

/** The part of a syntax node CodeParser reads; tree-sitter nodes and sqlParser.ts nodes both fit it */
export interface ParseNode {
  type: string;
  children: ParseNode[];
  startIndex: number;
  endIndex: number;
  startPosition: { row: number; column: number };
  endPosition: { row: number; column: number };
}

export interface PointOfInterest {
  node: ParseNode;
  label: string;
}

export class CodeParser {
  private languageNames: LanguageName[];
  private languages: Map<LanguageName, Parser.Language> = new Map();

  constructor(fileExtensions?: FileExtension[] | FileExtension) {
    const extensions =
      fileExtensions === undefined
        ? []
        : Array.isArray(fileExtensions)
          ? fileExtensions
          : [fileExtensions];

    this.languageNames = extensions
      .map((ext) => LANGUAGE_EXTENSION_MAP[ext])
      .filter((name): name is LanguageName => Boolean(name));

    this.loadLanguages();
  }

  /** Lazily requires each grammar package. No cloning, no compiling. */
  private loadLanguages(): void {
    for (const language of new Set(this.languageNames)) {
      // Parsed by sqlParser.ts in parseCode, no grammar to load
      if (language === "sql") continue;
      try {
        this.languages.set(language, CodeParser.requireLanguage(language));
        console.info(`Loaded parser for ${language}`);
      } catch (err) {
        console.error(
          `Failed to load parser for ${language}. Is the npm package installed? Error: ${
            (err as Error).message
          }`,
        );
      }
    }
  }

  private static requireLanguage(language: LanguageName): Parser.Language {
    switch (language) {
      case "python":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-python");
      case "javascript":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-javascript");
      case "typescript":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-typescript").typescript;
      case "tsx":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-typescript").tsx;
      case "php":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-php").php;
      case "ruby":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-ruby");
      case "go":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-go");
      case "css":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-css");
      case "java":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-java");
      case "cpp":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-cpp");
      case "c":
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require("tree-sitter-c");
      default:
        throw new Error(`Unsupported language: ${language}`);
    }
  }

  parseCode(code: string, fileExtension: FileExtension): ParseNode | null {
    const languageName = LANGUAGE_EXTENSION_MAP[fileExtension];
    if (!languageName) {
      console.error(`Unsupported file type: ${fileExtension}`);
      return null;
    }

    if (languageName === "sql") return parseSql(code).rootNode;

    const language = this.languages.get(languageName);
    if (!language) {
      console.error("Language parser not found");
      return null;
    }

    const parser = new Parser();
    parser.setLanguage(language);
    const tree = parser.parse(code);
    return tree ? tree.rootNode : null;
  }

  extractPointsOfInterest(
    node: ParseNode,
    fileExtension: FileExtension,
  ): PointOfInterest[] {
    const nodeTypesOfInterest =
      CodeParser.getNodeTypesOfInterest(fileExtension);

    const points: PointOfInterest[] = [];
    if (node.type in nodeTypesOfInterest) {
      points.push({ node, label: nodeTypesOfInterest[node.type] });
    }

    for (const child of node.children) {
      points.push(...this.extractPointsOfInterest(child, fileExtension));
    }

    return points;
  }

  private static getNodeTypesOfInterest(
    fileExtension: FileExtension,
  ): Record<string, string> {
    const nodeTypes: Record<string, Record<string, string>> = {
      py: {
        import_statement: "Import",
        export_statement: "Export",
        class_definition: "Class",
        function_definition: "Function",
      },
      css: {
        tag_name: "Tag",
        "@media": "Media Query",
      },
      js: {
        import_statement: "Import",
        export_statement: "Export",
        class_declaration: "Class",
        function_declaration: "Function",
        arrow_function: "Arrow Function",
        statement_block: "Block",
      },
      ts: {
        import_statement: "Import",
        export_statement: "Export",
        class_declaration: "Class",
        function_declaration: "Function",
        arrow_function: "Arrow Function",
        statement_block: "Block",
        interface_declaration: "Interface",
        type_alias_declaration: "Type Alias",
      },
      php: {
        namespace_definition: "Namespace",
        class_declaration: "Class",
        method_declaration: "Method",
        function_definition: "Function",
        interface_declaration: "Interface",
        trait_declaration: "Trait",
      },
      rb: {
        class: "Class",
        method: "Method",
        module: "Module",
        singleton_class: "Singleton Class",
        begin: "Begin Block",
      },
      go: {
        import_declaration: "Import",
        function_declaration: "Function",
        method_declaration: "Method",
        type_declaration: "Type",
        struct_type: "Struct",
        interface_type: "Interface",
        package_clause: "Package",
      },
      java: {
        package_declaration: "Package",
        import_declaration: "Import",
        class_declaration: "Class",
        interface_declaration: "Interface",
        enum_declaration: "Enum",
        record_declaration: "Record",
        annotation_type_declaration: "Annotation Type",
        method_declaration: "Method",
        constructor_declaration: "Constructor",
      },
      cpp: {
        preproc_include: "Include",
        namespace_definition: "Namespace",
        template_declaration: "Template",
        class_specifier: "Class",
        struct_specifier: "Struct",
        union_specifier: "Union",
        enum_specifier: "Enum",
        function_definition: "Function",
      },
      c: {
        preproc_include: "Include",
        type_definition: "Type",
        struct_specifier: "Struct",
        union_specifier: "Union",
        enum_specifier: "Enum",
        function_definition: "Function",
      },
      // Statements sqlParser.ts can't parse (CREATE INDEX, functions, ...) come back as ERROR
      // nodes spanning the statement, so they still get indexed
      sql: {
        statement: "Statement",
        ERROR: "Statement",
      },
    };

    if (fileExtension in nodeTypes) {
      return nodeTypes[fileExtension];
    } else if (fileExtension === "jsx") {
      return nodeTypes["js"];
    } else if (fileExtension === "tsx") {
      return nodeTypes["ts"];
    }
    throw new Error("Unsupported file type");
  }

  private static getNodesForComments(
    fileExtension: FileExtension,
  ): Record<string, string> {
    const nodeTypes: Record<string, Record<string, string>> = {
      py: {
        comment: "Comment",
        decorator: "Decorator",
      },
      css: {
        comment: "Comment",
      },
      js: {
        comment: "Comment",
        decorator: "Decorator",
      },
      ts: {
        comment: "Comment",
        decorator: "Decorator",
      },
      php: {
        comment: "Comment",
        attribute: "Attribute",
      },
      rb: {
        comment: "Comment",
      },
      go: {
        comment: "Comment",
      },
      java: {
        line_comment: "Comment",
        block_comment: "Comment",
        marker_annotation: "Annotation",
        annotation: "Annotation",
      },
      cpp: {
        comment: "Comment",
      },
      c: {
        comment: "Comment",
      },
      // sqlParser.ts drops comments while tokenizing, so its tree has no comment nodes
      sql: {},
    };

    if (fileExtension in nodeTypes) {
      return nodeTypes[fileExtension];
    } else if (fileExtension === "jsx") {
      return nodeTypes["js"];
    } else if (fileExtension === "tsx") {
      return nodeTypes["ts"];
    }
    throw new Error("Unsupported file type");
  }

  extractComments(
    node: ParseNode,
    fileExtension: FileExtension,
  ): PointOfInterest[] {
    const nodeTypesOfInterest = CodeParser.getNodesForComments(fileExtension);

    const comments: PointOfInterest[] = [];
    if (node.type in nodeTypesOfInterest) {
      comments.push({ node, label: nodeTypesOfInterest[node.type] });
    }

    for (const child of node.children) {
      comments.push(...this.extractComments(child, fileExtension));
    }

    return comments;
  }

  getLinesForPointsOfInterest(
    code: string,
    fileExtension: FileExtension,
  ): number[] {
    const rootNode = this.parseCode(code, fileExtension);
    if (!rootNode)
      throw new Error("Unsupported file type or language parser not found");

    const points = this.extractPointsOfInterest(rootNode, fileExtension);
    return CodeParser.dedupedLinesByLabel(points);
  }

  getLinesForComments(code: string, fileExtension: FileExtension): number[] {
    const rootNode = this.parseCode(code, fileExtension);
    if (!rootNode)
      throw new Error("Unsupported file type or language parser not found");

    const comments = this.extractComments(rootNode, fileExtension);
    return CodeParser.dedupedLinesByLabel(comments);
  }

  private static dedupedLinesByLabel(points: PointOfInterest[]): number[] {
    const byLabel = new Map<string, Set<number>>();

    for (const { node, label } of points) {
      const startLine = node.startPosition.row;
      if (!byLabel.has(label)) byLabel.set(label, new Set());
      byLabel.get(label)!.add(startLine);
    }

    const lines: number[] = [];
    for (const lineSet of byLabel.values()) {
      lines.push(...lineSet);
    }
    return lines;
  }

  printAllLineTypes(code: string, fileExtension: FileExtension): void {
    const rootNode = this.parseCode(code, fileExtension);
    if (!rootNode) {
      console.error("Language parser not found or unsupported file type");
      return;
    }

    const lineToNodeType = this.mapLineToNodeType(rootNode);
    const codeLines = code.split("\n");

    for (const [lineNum, nodeTypes] of [...lineToNodeType.entries()].sort(
      (a, b) => a[0] - b[0],
    )) {
      const lineContent = codeLines[lineNum - 1];
      console.log(
        `line ${lineNum}: ${nodeTypes.join(", ")} | Code: ${lineContent}`,
      );
    }
  }

  mapLineToNodeType(
    node: ParseNode,
    lineToNodeType: Map<number, string[]> = new Map(),
  ): Map<number, string[]> {
    const startLine = node.startPosition.row + 1; // 1-indexed, matching the original

    if (!lineToNodeType.has(startLine)) {
      lineToNodeType.set(startLine, []);
    }
    lineToNodeType.get(startLine)!.push(node.type);

    for (const child of node.children) {
      this.mapLineToNodeType(child, lineToNodeType);
    }

    return lineToNodeType;
  }
}
