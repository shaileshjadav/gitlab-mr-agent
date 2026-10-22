/**
 * Zero-dependency SQL parser that emits a tree-sitter-style syntax tree, so CodeParser can treat
 * SQL like its grammar-backed languages. The npm SQL grammars ship no prebuilt binaries and need
 * Python plus a C toolchain to install; this needs nothing. Node names follow
 * DerekStride/tree-sitter-sql where practical.
 *
 * Supports: SELECT (DISTINCT, aliases, JOINs, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT/OFFSET,
 * subqueries, WITH/CTEs, UNION/INTERSECT/EXCEPT), INSERT, UPDATE, DELETE, CREATE TABLE, CASE, IN,
 * LIKE, BETWEEN, IS NULL, EXISTS, function calls, parameters (? $1 :name @name), comments.
 * Unparseable statements become ERROR nodes; parsing continues at the next ";".
 */

export type Point = { row: number; column: number };

export type SqlNode = {
  type: string;
  /** Set on leaves only */
  text?: string;
  /** Field name in the parent, e.g. "name", "left" */
  field?: string;
  /** false for anonymous operator leaves, like tree-sitter's unnamed nodes */
  named?: boolean;
  /** Why an ERROR node failed to parse */
  message?: string;
  hasError?: boolean;
  startIndex: number;
  endIndex: number;
  startPosition: Point;
  endPosition: Point;
  children: SqlNode[];
};

type Token = {
  type: string;
  value: string;
  raw: string;
  start: number;
  end: number;
  startPosition: Point;
  endPosition: Point;
};

// Children as the builders collect them: nested lists, with optional parts left as null
type Kids = (SqlNode | null | undefined | Kids)[];

const KEYWORDS = new Set(
  `
  select distinct all from where group by having order asc desc limit offset
  as on join inner left right full outer cross and or not in is null like
  ilike between exists case when then else end insert into values update set
  delete create table primary key foreign references unique constraint
  default true false union intersect except with if
`
    .trim()
    .split(/\s+/),
);

// Keywords that may also be used as plain identifiers (column/table names)
const SOFT = new Set([
  "key", "default", "if", "primary", "foreign", "references",
  "unique", "table", "asc", "desc", "offset", "all",
]);

const TOKEN_RX: [string, RegExp][] = [
  ["string", /'(?:[^']|'')*'/y],
  ["ident", /"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]/y],
  ["number", /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y],
  ["word", /[A-Za-z_][A-Za-z0-9_$]*/y],
  ["param", /\?|\$\d+|[:@][A-Za-z_]\w*/y],
  ["op", /<=|>=|<>|!=|\|\||[=<>+\-*/%]/y],
  ["punct", /[(),.;]/y],
];

export function tokenize(src: string): Token[] {
  const toks: Token[] = [];
  let i = 0;
  let row = 0;
  let col = 0;
  const move = (to: number) => {
    for (; i < to; i++) {
      if (src[i] === "\n") {
        row++;
        col = 0;
      } else col++;
    }
  };

  outer: while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      move(i + 1);
      continue;
    }
    if (src.startsWith("--", i)) {
      const e = src.indexOf("\n", i);
      move(e < 0 ? src.length : e);
      continue;
    }
    if (src.startsWith("/*", i)) {
      const e = src.indexOf("*/", i + 2);
      move(e < 0 ? src.length : e + 2);
      continue;
    }
    for (const [type, rx] of TOKEN_RX) {
      rx.lastIndex = i;
      const m = rx.exec(src);
      if (!m) continue;
      const start = i;
      const startPosition = { row, column: col };
      move(i + m[0].length);
      const t: Token = { type, value: m[0], raw: m[0], start, end: i, startPosition, endPosition: { row, column: col } };
      if (type === "word") {
        const lw = m[0].toLowerCase();
        if (KEYWORDS.has(lw)) {
          t.type = "keyword";
          t.value = lw;
        } else t.type = "ident";
      }
      toks.push(t);
      continue outer;
    }
    const start = i;
    const sp = { row, column: col };
    move(i + 1);
    toks.push({ type: "unknown", value: c, raw: c, start, end: i, startPosition: sp, endPosition: { row, column: col } });
  }
  return toks;
}

const f = (field: string, node: SqlNode): SqlNode => {
  node.field = field;
  return node;
};

function flatten(kids: Kids, out: SqlNode[] = []): SqlNode[] {
  for (const k of kids) {
    if (Array.isArray(k)) flatten(k, out);
    else if (k) out.push(k);
  }
  return out;
}

class SqlParser {
  private toks: Token[];
  private i = 0;

  constructor(private src: string) {
    this.toks = tokenize(src);
  }

  // ---------- token helpers ----------
  private peek(o = 0): Token | undefined {
    return this.toks[this.i + o];
  }
  private next(): Token {
    return this.toks[this.i++]!;
  }
  private atEnd() {
    return this.i >= this.toks.length;
  }
  private isKw(...ws: string[]) {
    const t = this.peek();
    return !!t && t.type === "keyword" && ws.includes(t.value);
  }
  private isP(v: string) {
    const t = this.peek();
    return !!t && (t.type === "punct" || t.type === "op") && t.value === v;
  }
  private isIdent() {
    const t = this.peek();
    return !!t && (t.type === "ident" || (t.type === "keyword" && SOFT.has(t.value)));
  }

  private fail(msg: string): never {
    const t = this.peek();
    const p = t ? t.startPosition : { row: 0, column: 0 };
    throw new SyntaxError(
      `${msg} at line ${p.row + 1}, col ${p.column + 1}` + (t ? ` near "${t.raw}"` : " (end of input)"),
    );
  }
  private punct(v: string) {
    if (!this.isP(v)) this.fail(`Expected "${v}"`);
    return this.next();
  }
  private kw(w: string) {
    if (!this.isKw(w)) this.fail(`Expected ${w.toUpperCase()}`);
    return this.leaf(this.next(), `keyword_${w}`);
  }

  // ---------- node builders ----------
  private leaf(tok: Token, type: string): SqlNode {
    return {
      type,
      text: tok.raw,
      startIndex: tok.start,
      endIndex: tok.end,
      startPosition: tok.startPosition,
      endPosition: tok.endPosition,
      children: [],
    };
  }
  private opLeaf() {
    const t = this.next();
    const n = this.leaf(t, t.value);
    n.named = false;
    return n;
  }
  private mk(type: string, startTok: Token | undefined, children: Kids): SqlNode {
    const end = this.toks[this.i - 1]!;
    const start = startTok ?? end;
    const kids = flatten(children);
    const n: SqlNode = {
      type,
      startIndex: start.start,
      endIndex: end.end,
      startPosition: start.startPosition,
      endPosition: end.endPosition,
      children: kids,
    };
    if (!kids.length) n.text = this.src.slice(n.startIndex, n.endIndex);
    return n;
  }
  private identifier() {
    if (!this.isIdent()) this.fail("Expected identifier");
    return this.leaf(this.next(), "identifier");
  }

  // ---------- program / statements ----------
  program(): { rootNode: SqlNode; errors: string[] } {
    const kids: SqlNode[] = [];
    const errors: string[] = [];
    while (!this.atEnd()) {
      if (this.isP(";")) {
        this.next();
        continue;
      }
      const startI = this.i;
      try {
        const st = this.statement();
        if (!this.atEnd() && !this.isP(";")) this.fail('Expected ";"');
        kids.push(st);
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
        if (this.i === startI) this.i++;
        while (!this.atEnd() && !this.isP(";")) this.i++;
        const err = this.mk("ERROR", this.toks[startI], []);
        err.message = e.message;
        kids.push(err);
        errors.push(e.message);
      }
    }
    const lines = this.src.split("\n");
    const rootNode: SqlNode = {
      type: "program",
      startIndex: 0,
      endIndex: this.src.length,
      startPosition: { row: 0, column: 0 },
      endPosition: { row: lines.length - 1, column: lines[lines.length - 1]!.length },
      children: kids,
      hasError: errors.length > 0,
    };
    return { rootNode, errors };
  }

  private statement() {
    const s = this.peek();
    let body: Kids | SqlNode;
    if (this.isKw("select", "with") || this.isP("(")) body = this.query();
    else if (this.isKw("insert")) body = this.insert();
    else if (this.isKw("update")) body = this.update();
    else if (this.isKw("delete")) body = this.del();
    else if (this.isKw("create")) body = this.createTable();
    else this.fail("Unsupported statement");
    return this.mk("statement", s, [body]);
  }

  // WITH ... SELECT ... [UNION SELECT ...]
  private query(): Kids {
    const parts: Kids = [];
    if (this.isKw("with")) {
      parts.push(this.kw("with"), this.cte());
      while (this.isP(",")) {
        this.next();
        parts.push(this.cte());
      }
    }
    const s = this.peek();
    let body: Kids = this.selectCore();
    while (this.isKw("union", "intersect", "except")) {
      const op: Kids = [this.kw(this.peek()!.value)];
      if (this.isKw("all")) op.push(this.kw("all"));
      const right = this.selectCore();
      body = [this.mk("set_operation", s, [body, op, right])];
    }
    return [...parts, ...body];
  }

  private cte() {
    const s = this.peek();
    const kids: Kids = [f("name", this.identifier()), this.kw("as")];
    const ps = this.peek();
    this.punct("(");
    const q = this.query();
    this.punct(")");
    kids.push(this.mk("subquery", ps, q));
    return this.mk("cte", s, kids);
  }

  private selectCore(): Kids {
    if (this.isP("(")) {
      const s = this.peek();
      this.next();
      const q = this.query();
      this.punct(")");
      return [this.mk("subquery", s, q)];
    }
    const s = this.peek();
    const sel: Kids = [this.kw("select")];
    if (this.isKw("distinct")) sel.push(this.kw("distinct"));
    else if (this.isKw("all")) sel.push(this.kw("all"));
    const es = this.peek();
    const terms = [this.term()];
    while (this.isP(",")) {
      this.next();
      terms.push(this.term());
    }
    sel.push(this.mk("select_expression", es, terms));
    const out: Kids = [this.mk("select", s, sel)];
    if (this.isKw("from")) out.push(this.fromClause());
    else this.tail(out);
    return out;
  }

  private term() {
    const s = this.peek();
    const kids: Kids = [f("value", this.expr())];
    this.alias(kids);
    return this.mk("term", s, kids);
  }

  private alias(kids: Kids) {
    if (this.isKw("as")) {
      kids.push(this.kw("as"), f("alias", this.identifier()));
    } else if (this.peek()?.type === "ident") kids.push(f("alias", this.identifier()));
  }

  private fromClause() {
    const s = this.peek();
    const kids: Kids = [this.kw("from"), this.relation()];
    for (;;) {
      if (this.isP(",")) {
        this.next();
        kids.push(this.relation());
        continue;
      }
      if (this.isKw("join", "inner", "left", "right", "full", "cross")) {
        kids.push(this.join());
        continue;
      }
      break;
    }
    this.tail(kids);
    return this.mk("from", s, kids);
  }

  private relation() {
    const s = this.peek();
    let target: SqlNode;
    if (this.isP("(")) {
      this.next();
      const q = this.query();
      this.punct(")");
      target = this.mk("subquery", s, q);
    } else target = this.objectRef();
    const kids: Kids = [target];
    this.alias(kids);
    return this.mk("relation", s, kids);
  }

  private objectRef() {
    const s = this.peek();
    const first = this.identifier();
    if (this.isP(".")) {
      this.next();
      const second = this.identifier();
      return this.mk("object_reference", s, [f("schema", first), f("name", second)]);
    }
    return this.mk("object_reference", s, [f("name", first)]);
  }

  private join() {
    const s = this.peek();
    const kids: Kids = [];
    if (this.isKw("inner", "cross")) kids.push(this.kw(this.peek()!.value));
    else if (this.isKw("left", "right", "full")) {
      kids.push(this.kw(this.peek()!.value));
      if (this.isKw("outer")) kids.push(this.kw("outer"));
    }
    kids.push(this.kw("join"), this.relation());
    if (this.isKw("on")) kids.push(this.kw("on"), f("predicate", this.expr()));
    return this.mk("join", s, kids);
  }

  private where() {
    const s = this.peek();
    return this.mk("where", s, [this.kw("where"), f("predicate", this.expr())]);
  }

  // WHERE / GROUP BY / HAVING / ORDER BY / LIMIT
  private tail(kids: Kids) {
    if (this.isKw("where")) kids.push(this.where());
    if (this.isKw("group")) {
      const s = this.peek();
      kids.push(this.mk("group_by", s, [this.kw("group"), this.kw("by"), this.exprList()]));
    }
    if (this.isKw("having")) {
      const s = this.peek();
      kids.push(this.mk("having", s, [this.kw("having"), f("predicate", this.expr())]));
    }
    if (this.isKw("order")) {
      const s = this.peek();
      const k: Kids = [this.kw("order"), this.kw("by")];
      const target = () => {
        const os = this.peek();
        const t: Kids = [f("expression", this.expr())];
        if (this.isKw("asc", "desc")) t.push(this.kw(this.peek()!.value));
        return this.mk("order_target", os, t);
      };
      k.push(target());
      while (this.isP(",")) {
        this.next();
        k.push(target());
      }
      kids.push(this.mk("order_by", s, k));
    }
    if (this.isKw("limit")) {
      const s = this.peek();
      const k: Kids = [this.kw("limit"), this.expr()];
      if (this.isKw("offset")) k.push(this.kw("offset"), this.expr());
      kids.push(this.mk("limit", s, k));
    }
  }

  private insert() {
    const s = this.peek();
    const k: Kids = [this.kw("insert"), this.kw("into"), this.objectRef()];
    if (this.isP("(")) {
      const ls = this.peek();
      this.next();
      const cols = [this.identifier()];
      while (this.isP(",")) {
        this.next();
        cols.push(this.identifier());
      }
      this.punct(")");
      k.push(this.mk("column_list", ls, cols));
    }
    if (this.isKw("values")) {
      k.push(this.kw("values"));
      const row = () => {
        const rs = this.peek();
        this.punct("(");
        const vals = this.exprList();
        this.punct(")");
        return this.mk("list", rs, vals);
      };
      k.push(row());
      while (this.isP(",")) {
        this.next();
        k.push(row());
      }
    } else k.push(this.query());
    return this.mk("insert", s, k);
  }

  private update() {
    const s = this.peek();
    const k: Kids = [this.kw("update"), this.relation(), this.kw("set")];
    const assignment = () => {
      const as = this.peek();
      const left = this.primary();
      this.punct("=");
      return this.mk("assignment", as, [f("left", left), f("right", this.expr())]);
    };
    k.push(assignment());
    while (this.isP(",")) {
      this.next();
      k.push(assignment());
    }
    if (this.isKw("where")) k.push(this.where());
    return this.mk("update", s, k);
  }

  private del() {
    const s = this.peek();
    const k: Kids = [this.kw("delete"), this.kw("from"), this.objectRef()];
    if (this.isKw("where")) k.push(this.where());
    return this.mk("delete", s, k);
  }

  private createTable() {
    const s = this.peek();
    const k: Kids = [this.kw("create"), this.kw("table")];
    if (this.isKw("if")) k.push(this.kw("if"), this.kw("not"), this.kw("exists"));
    k.push(this.objectRef());
    const cs = this.peek();
    this.punct("(");
    const defs = [this.columnDef()];
    while (this.isP(",")) {
      this.next();
      defs.push(this.columnDef());
    }
    this.punct(")");
    k.push(this.mk("column_definitions", cs, defs));
    return this.mk("create_table", s, k);
  }

  // Skip tokens until a top-level "," or ")"
  private skipBalanced() {
    let depth = 0;
    while (!this.atEnd()) {
      if (depth === 0 && (this.isP(",") || this.isP(")"))) break;
      if (this.isP("(")) depth++;
      if (this.isP(")")) depth--;
      this.next();
    }
  }

  private columnDef() {
    const s = this.peek();
    if (this.isKw("primary", "foreign", "unique", "constraint")) {
      this.skipBalanced();
      return this.mk("constraint", s, []);
    }
    const kids: Kids = [f("name", this.identifier())];
    const ts = this.peek();
    if (!ts || ts.type === "punct") this.fail("Expected data type");
    this.next();
    if (this.isP("(")) {
      this.next();
      while (!this.isP(")")) {
        if (this.atEnd()) this.fail("Unclosed type arguments");
        this.next();
      }
      this.next();
    }
    kids.push(f("type", this.mk("data_type", ts, [])));
    const rs = this.peek();
    const before = this.i;
    this.skipBalanced();
    if (this.i > before) kids.push(this.mk("column_constraints", rs, []));
    return this.mk("column_definition", s, kids);
  }

  // ---------- expressions (lowest to highest precedence) ----------
  private exprList() {
    const out = [this.expr()];
    while (this.isP(",")) {
      this.next();
      out.push(this.expr());
    }
    return out;
  }

  private expr(): SqlNode {
    return this.orExpr();
  }

  private leftAssoc(sub: () => SqlNode, test: () => boolean, takeOp: () => SqlNode) {
    const s = this.peek();
    let l = sub();
    while (test()) {
      const op = takeOp();
      const r = sub();
      l = this.mk("binary_expression", s, [f("left", l), f("operator", op), f("right", r)]);
    }
    return l;
  }

  private orExpr() {
    return this.leftAssoc(() => this.andExpr(), () => this.isKw("or"), () => this.kw("or"));
  }
  private andExpr() {
    return this.leftAssoc(() => this.notExpr(), () => this.isKw("and"), () => this.kw("and"));
  }

  private notExpr(): SqlNode {
    if (!this.isKw("not")) return this.comparison();
    const s = this.peek();
    const op = this.kw("not");
    return this.mk("unary_expression", s, [f("operator", op), f("operand", this.notExpr())]);
  }

  private comparison() {
    const s = this.peek();
    const l = this.additive();
    const t = this.peek();
    const bin = (kids: Kids) => this.mk("binary_expression", s, kids);

    if (t && t.type === "op" && ["=", "<", ">", "<=", ">=", "<>", "!="].includes(t.value)) {
      const op = this.opLeaf();
      return bin([f("left", l), f("operator", op), f("right", this.additive())]);
    }
    if (this.isKw("is")) {
      const ops: Kids = [f("operator", this.kw("is"))];
      if (this.isKw("not")) ops.push(this.kw("not"));
      return bin([f("left", l), ops, f("right", this.primary())]);
    }

    let neg: SqlNode | null = null;
    const n1 = this.peek(1);
    if (this.isKw("not") && n1 && n1.type === "keyword" && ["in", "like", "ilike", "between"].includes(n1.value)) {
      neg = this.kw("not");
    }
    if (this.isKw("in")) {
      const op = this.kw("in");
      const ls = this.peek();
      this.punct("(");
      const isQuery = this.isKw("select", "with");
      const inner = isQuery ? this.query() : this.exprList();
      this.punct(")");
      return bin([f("left", l), neg, f("operator", op), f("right", this.mk(isQuery ? "subquery" : "list", ls, inner))]);
    }
    if (this.isKw("like", "ilike")) {
      const op = this.kw(this.peek()!.value);
      return bin([f("left", l), neg, f("operator", op), f("right", this.additive())]);
    }
    if (this.isKw("between")) {
      const kids: Kids = [
        f("left", l), neg, this.kw("between"),
        f("low", this.additive()), this.kw("and"), f("high", this.additive()),
      ];
      return this.mk("between_expression", s, kids);
    }
    if (neg) this.fail("Expected IN, LIKE or BETWEEN after NOT");
    return l;
  }

  private additive() {
    return this.leftAssoc(
      () => this.multiplicative(),
      () => this.isP("+") || this.isP("-") || this.isP("||"),
      () => this.opLeaf(),
    );
  }

  private multiplicative() {
    return this.leftAssoc(
      () => this.unary(),
      () => this.isP("*") || this.isP("/") || this.isP("%"),
      () => this.opLeaf(),
    );
  }

  private unary(): SqlNode {
    if (this.isP("-") || this.isP("+")) {
      const s = this.peek();
      const op = this.opLeaf();
      return this.mk("unary_expression", s, [f("operator", op), f("operand", this.unary())]);
    }
    return this.primary();
  }

  private primary(): SqlNode {
    const s = this.peek();
    if (!s) this.fail("Unexpected end of input");
    if (s.type === "number" || s.type === "string") return this.leaf(this.next(), "literal");
    if (s.type === "param") return this.leaf(this.next(), "parameter");
    if (this.isKw("null", "true", "false")) return this.mk("literal", s, [this.kw(s.value)]);
    if (this.isP("*")) return this.leaf(this.next(), "all_fields");
    if (this.isKw("exists")) {
      const k = this.kw("exists");
      const ps = this.peek();
      this.punct("(");
      const q = this.query();
      this.punct(")");
      return this.mk("exists", s, [k, this.mk("subquery", ps, q)]);
    }
    if (this.isKw("case")) return this.caseExpr();
    if (this.isP("(")) {
      this.next();
      if (this.isKw("select", "with")) {
        const q = this.query();
        this.punct(")");
        return this.mk("subquery", s, q);
      }
      const e = this.expr();
      this.punct(")");
      return this.mk("parenthesized_expression", s, [e]);
    }
    if (this.isIdent()) {
      const name = this.identifier();
      if (this.isP("(")) {
        this.next();
        const args: Kids = [];
        if (this.isKw("distinct")) args.push(this.kw("distinct"));
        if (!this.isP(")")) args.push(this.exprList());
        this.punct(")");
        return this.mk("invocation", s, [f("name", name), args]);
      }
      if (this.isP(".")) {
        this.next();
        if (this.isP("*")) {
          this.next();
          return this.mk("all_fields", s, [f("table", name)]);
        }
        return this.mk("field", s, [f("table", name), f("name", this.identifier())]);
      }
      return this.mk("field", s, [f("name", name)]);
    }
    this.fail("Unexpected token");
  }

  private caseExpr() {
    const s = this.peek();
    const k: Kids = [this.kw("case")];
    if (!this.isKw("when")) k.push(f("value", this.expr()));
    while (this.isKw("when")) {
      const ws = this.peek();
      k.push(
        this.mk("when_clause", ws, [this.kw("when"), f("condition", this.expr()), this.kw("then"), f("result", this.expr())]),
      );
    }
    if (this.isKw("else")) k.push(this.kw("else"), f("else", this.expr()));
    k.push(this.kw("end"));
    return this.mk("case", s, k);
  }
}

// ---------- public API ----------
export function parse(src: string) {
  return new SqlParser(src).program();
}

/** Pretty S-expression, similar to tree.rootNode.toString() in tree-sitter */
export function toSExpression(node: SqlNode, depth = 0): string {
  const pad = "  ".repeat(depth);
  const prefix = node.field ? `${node.field}: ` : "";
  if (node.named === false) return `${pad}${prefix}"${node.type}"`;
  const showText = !node.children.length && !node.type.startsWith("keyword_");
  const head = `${pad}${prefix}(${node.type}` + (showText ? ` ${JSON.stringify(node.text)}` : "");
  if (!node.children.length) return `${head})`;
  return `${head}\n${node.children.map((c) => toSExpression(c, depth + 1)).join("\n")})`;
}

/** Every node of a given type, e.g. findAll(root, "object_reference") */
export function findAll(node: SqlNode, type: string, out: SqlNode[] = []): SqlNode[] {
  if (node.type === type) out.push(node);
  for (const c of node.children) findAll(c, type, out);
  return out;
}
