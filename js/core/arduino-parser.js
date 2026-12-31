import { listHelpers } from "../blocks/logic.js";

// `unsupported` marks code that can be valid Arduino code but cannot run in the simulator.
export class CodeError extends Error {
  constructor(message, line, unsupported = false) {
    super(`Line ${line}: ${message}`);
    this.line = line;
    this.unsupported = unsupported;
  }
}

const TYPES = new Set([
  "void", "int", "float", "double", "bool", "boolean", "long", "short", "char",
  "byte", "word", "String", "unsigned", "signed", "uint8_t", "uint16_t", "uint32_t", "Servo",
  "int8_t", "int16_t", "int32_t", "size_t", "auto", "LiquidCrystal_I2C", "BBList",
]);
// C++ words that the simulator cannot run.
const ADVANCED = new Set(["class", "struct", "union", "enum", "typedef", "template", "namespace", "using", "new", "delete",
  "goto", "try", "throw", "extern", "inline", "constexpr", "sizeof", "static_cast", "reinterpret_cast", "asm"]);
const QUALIFIERS = new Set(["const", "static", "volatile"]);

export function typeKind(words) {
  if (words.includes("Servo")) return "Servo";
  if (words.includes("LiquidCrystal_I2C")) return "LiquidCrystal_I2C";
  if (words.includes("BBList")) return "BBList";
  if (words.includes("String")) return "String";
  if (words.includes("float") || words.includes("double")) return "float";
  if (words.includes("bool") || words.includes("boolean")) return "bool";
  if (words.includes("void")) return "void";
  if (words.includes("auto")) return "auto";
  return "int";
}

function tokenize(source) {
  const tokens = [];
  const defines = new Map();
  let i = 0, line = 1;
  const ops = ["->", "::", "<<=", ">>=", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=",
    "==", "!=", "<=", ">=", "&&", "||", "<<", ">>", "+", "-", "*", "/", "%", "=", "<", ">",
    "!", "&", "|", "^", "~", "?", ":", ";", ",", ".", "(", ")", "{", "}", "[", "]"];

  while (i < source.length) {
    const c = source[i];
    if (c === "\n") { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (source.startsWith("//", i)) {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) throw new CodeError("This comment needs */ at the end.", line);
      line += source.slice(i, end).split("\n").length - 1;
      i = end + 2;
      continue;
    }
    if (c === "#") {
      let end = source.indexOf("\n", i);
      if (end < 0) end = source.length;
      const directive = source.slice(i, end).replace(/\/\/.*$/, "").trim();
      const def = /^#\s*define\s+([A-Za-z_]\w*)(.*)$/.exec(directive);
      if (def) {
        if (def[2].startsWith("(") && !/^\s/.test(def[2])) {
          throw new CodeError("The simulator supports only simple #define values.", line, true);
        }
        defines.set(def[1], tokenize(def[2]).tokens.map((t) => ({ ...t, line })));
      } else if (/^#\s*include\s*[<"](?:Arduino|Servo|ESP32Servo|Wire|LiquidCrystal_I2C)\.h[>"]/.test(directive)) {
        // Arduino.h is included automatically.
      } else {
        throw new CodeError(`The simulator does not have “${directive}”.`, line, true);
      }
      i = end;
      continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(source[i + 1] || ""))) {
      const m = /^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?:[uUlLfF]*)/.exec(source.slice(i));
      const raw = m[0];
      let value, float = false;
      if (/^0[xX]/.test(raw)) value = parseInt(raw, 16);
      else if (/^0[bB]/.test(raw)) value = parseInt(raw.replace(/[uUlL]+$/, "").slice(2), 2);
      else {
        const clean = raw.replace(/[uUlLfF]+$/, "");
        value = Number(clean);
        float = /[.eE]/.test(clean) || /[fF]$/.test(raw);
      }
      tokens.push({ type: "number", value, float, line });
      i += raw.length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(source.slice(i));
      const word = m[0];
      if (defines.has(word)) tokens.push(...defines.get(word).map((t) => ({ ...t, line })));
      else tokens.push({ type: "id", value: word, line });
      i += word.length;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, value = "";
      while (j < source.length && source[j] !== c) {
        if (source[j] === "\n") throw new CodeError("Close the quotation marks on this line.", line);
        if (source[j] === "\\") {
          j++;
          const e = source[j];
          value += ({ n: "\n", t: "\t", r: "\r", "0": "\0" })[e] ?? e;
        } else value += source[j];
        j++;
      }
      if (j >= source.length) throw new CodeError("Close the quotation marks.", line);
      tokens.push(c === '"' ? { type: "string", value, line } : { type: "number", value: value.charCodeAt(0), float: false, line });
      i = j + 1;
      continue;
    }
    const op = ops.find((o) => source.startsWith(o, i));
    if (!op) throw new CodeError(`Unexpected character “${c}”.`, line);
    tokens.push({ type: "op", value: op, line });
    i += op.length;
  }
  return { tokens, defines };
}

export function parseArduino(source) {
  // The generated arm sketch checks for a classic ESP32 when compiled.
  // Keep the line numbers unchanged for the simulator.
  const simulated = source.replace(
    /^#if defined\(ESP32\) && \(!defined\(CONFIG_IDF_TARGET_ESP32\) \|\| !CONFIG_IDF_TARGET_ESP32\)\r?\n#error "This robot arm supports the classic ESP32 only, not ESP32-C3\."\r?\n#endif[ \t]*\r?$/m,
    (match) => match.replace(/[^\r\n]/g, " "),
  );
  // The simulator has its own version of the list code that blocks generate.
  const helper = listHelpers().trim();
  const { tokens } = tokenize(simulated.replace(/\r\n/g, "\n").replace(helper, helper.replace(/[^\n]/g, " ")));
  let pos = 0;
  const end = { type: "end", value: "", line: source.split("\n").length };
  const peek = (o = 0) => tokens[pos + o] || end;
  const is = (v, o = 0) => {
    const t = peek(o);
    return (t.type === "op" || t.type === "id") && t.value === v;
  };
  const next = () => tokens[pos++] || end;
  const fail = (message, t = peek(), unsupported = false) => { throw new CodeError(message, t.line, unsupported); };
  const checkWord = () => {
    const t = peek();
    if (t.type === "id" && ADVANCED.has(t.value)) fail(`The simulator does not support “${t.value}”.`, t, true);
  };
  // Two names in a row start with a type, such as a type from a library.
  const unknownType = () => {
    if (!startsType() && peek().type === "id" && peek(1).type === "id" && !["else", "return", "case", "do", "goto"].includes(peek().value)) {
      fail(`The simulator does not know the type “${peek().value}”. Check the spelling. It may come from a library.`, peek(), true);
    }
  };
  const eat = (v) => {
    if (!is(v)) {
      const t = peek();
      const found = t.type === "end" ? "the end of the code" : `“${t.value}”`;
      const previous = tokens[pos - 1];
      if (v === ";" && previous) throw new CodeError(`Add a semicolon (;) after “${previous.value}”.`, previous.line);
      fail(`Expected “${v}”, found ${found}.`);
    }
    return next();
  };
  const accept = (v) => is(v) ? (next(), true) : false;
  const ident = () => {
    const t = peek();
    if (t.type !== "id") fail(`Expected a name, found ${t.type === "end" ? "the end of the code" : `“${t.value}”`}.`);
    return next().value;
  };
  const startsType = () => peek().type === "id" && (TYPES.has(peek().value) || QUALIFIERS.has(peek().value));

  function parseType() {
    const words = [];
    let constant = false;
    while (startsType()) {
      const w = next().value;
      if (w === "const") constant = true;
      words.push(w);
    }
    if (!words.some((w) => TYPES.has(w))) fail("Expected a type, such as int or float.");
    accept("&");
    if (is("*")) {
      if (!words.includes("char")) fail("The simulator does not support pointers (*).", peek(), true);
      next();
      accept("const");
      return { type: "String", constant: false };
    }
    return { type: typeKind(words), constant };
  }

  function initializer() {
    if (accept("{")) {
      const items = [];
      while (!is("}")) {
        items.push(expression());
        if (!accept(",")) break;
      }
      eat("}");
      return { kind: "array", items };
    }
    return expression();
  }

  function declarationRest(type, line, terminator = true) {
    const vars = [];
    do {
      const name = ident();
      let array = null;
      if (accept("[")) {
        array = is("]") ? { kind: "autoSize" } : expression();
        eat("]");
        if (is("[")) fail("The simulator supports arrays with one pair of [ ].", peek(), true);
      }
      let init = accept("=") ? initializer() : null;
      if (!init && type.type === "LiquidCrystal_I2C" && accept("(")) {
        const items = [];
        if (!is(")")) {
          do { items.push(expression()); } while (accept(","));
        }
        eat(")");
        init = { kind: "array", items };
      }
      vars.push({ name, array, init });
    } while (accept(","));
    if (terminator) eat(";");
    return { kind: "decl", ...type, vars, line };
  }

  function block() {
    const line = eat("{").line;
    const body = [];
    while (!is("}")) {
      if (peek().type === "end") fail("Add } to close this block.", { line });
      body.push(statement());
    }
    eat("}");
    return { kind: "block", body, line };
  }

  function statement() {
    const line = peek().line;
    if (is("{")) return block();
    if (accept(";")) return { kind: "empty", line };
    checkWord();
    unknownType();
    if (startsType()) return declarationRest(parseType(), line);
    if (accept("if")) {
      eat("(");
      const test = expression();
      eat(")");
      const yes = statement();
      const no = accept("else") ? statement() : null;
      return { kind: "if", test, yes, no, line };
    }
    if (accept("while")) {
      eat("(");
      const test = expression();
      eat(")");
      return { kind: "while", test, body: statement(), line };
    }
    if (accept("do")) {
      const body = statement();
      eat("while");
      eat("(");
      const test = expression();
      eat(")");
      eat(";");
      return { kind: "do", test, body, line };
    }
    if (accept("for")) {
      eat("(");
      let init = null;
      if (startsType()) init = declarationRest(parseType(), line);
      else {
        if (!is(";")) init = { kind: "expr", expr: expression(), line };
        eat(";");
      }
      const test = is(";") ? null : expression();
      eat(";");
      const update = is(")") ? null : expression();
      eat(")");
      return { kind: "for", init, test, update, body: statement(), line };
    }
    if (accept("switch")) {
      eat("(");
      const value = expression();
      eat(")");
      eat("{");
      const cases = [];
      while (!is("}")) {
        if (accept("case")) {
          const test = expression();
          eat(":");
          cases.push({ test, body: [] });
        } else if (accept("default")) {
          eat(":");
          cases.push({ test: null, body: [] });
        } else {
          if (!cases.length) fail("Start this switch with case or default.");
          cases[cases.length - 1].body.push(statement());
        }
      }
      eat("}");
      return { kind: "switch", value, cases, line };
    }
    if (accept("break")) { eat(";"); return { kind: "break", line }; }
    if (accept("continue")) { eat(";"); return { kind: "continue", line }; }
    if (accept("return")) {
      const value = is(";") ? null : expression();
      eat(";");
      return { kind: "return", value, line };
    }
    const expr = expression();
    eat(";");
    return { kind: "expr", expr, line };
  }

  const precedence = {
    "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5,
    "==": 6, "!=": 6, "<": 7, ">": 7, "<=": 7, ">=": 7,
    "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10,
  };

  function expression() {
    let left = assignment();
    while (is(",")) {
      // Commas separate arguments and declarations; only use comma expressions in for updates.
      break;
    }
    return left;
  }

  function assignment() {
    const left = conditional();
    const t = peek();
    if (t.type === "op" && ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="].includes(t.value)) {
      next();
      if (!["id", "index", "member"].includes(left.kind)) fail("Cannot assign a value here.", t);
      return { kind: "assign", op: t.value, target: left, value: assignment(), line: t.line };
    }
    return left;
  }

  function conditional() {
    const test = binary(1);
    if (accept("?")) {
      const yes = assignment();
      eat(":");
      const no = assignment();
      return { kind: "conditional", test, yes, no, line: test.line };
    }
    return test;
  }

  function binary(min) {
    let left = unary();
    while (true) {
      const t = peek();
      const p = t.type === "op" ? precedence[t.value] : undefined;
      if (!p || p < min) break;
      next();
      const right = binary(p + 1);
      left = { kind: "binary", op: t.value, left, right, line: t.line };
    }
    return left;
  }

  function unary() {
    const t = peek();
    if (t.type === "op" && ["!", "-", "+", "~", "++", "--"].includes(t.value)) {
      next();
      return { kind: "unary", op: t.value, arg: unary(), prefix: true, line: t.line };
    }
    if (is("(") && peek(1).type === "id" && TYPES.has(peek(1).value)) {
      next();
      const type = parseType();
      eat(")");
      return { kind: "cast", type: type.type, arg: unary(), line: t.line };
    }
    return postfix(primary());
  }

  function args() {
    eat("(");
    const list = [];
    if (!is(")")) {
      do { list.push(assignment()); } while (accept(","));
    }
    eat(")");
    return list;
  }

  function postfix(node) {
    while (true) {
      const t = peek();
      if (accept("[")) {
        const index = expression();
        eat("]");
        node = { kind: "index", object: node, index, line: t.line };
      } else if (accept(".")) {
        const name = ident();
        if (is("(")) node = { kind: "call", name: `${node.kind === "id" ? node.name : "?"}.${name}`, args: args(), object: node, line: t.line };
        else if (name === "size") node = { kind: "member", object: node, name, line: t.line };
        else fail(`The simulator does not support “.${name}”.`, t, true);
      } else if (is("->") || is("::")) {
        fail(`The simulator does not support “${t.value}”.`, t, true);
      } else if (is("++") || is("--")) {
        next();
        node = { kind: "unary", op: t.value, arg: node, prefix: false, line: t.line };
      } else return node;
    }
  }

  function primary() {
    checkWord();
    const t = next();
    if (t.type === "number") return { kind: "literal", value: t.value, float: t.float, line: t.line };
    if (t.type === "string") {
      let value = t.value;
      while (peek().type === "string") value += next().value;
      return { kind: "literal", value, line: t.line };
    }
    if (t.type === "id") {
      if (t.value === "true" || t.value === "false") return { kind: "literal", value: t.value === "true", line: t.line };
      if (is("(")) return { kind: "call", name: t.value, args: args(), line: t.line };
      return { kind: "id", name: t.value, line: t.line };
    }
    if (t.type === "op" && t.value === "(") {
      const e = expression();
      eat(")");
      return e;
    }
    if (t.type === "op" && t.value === "{") {
      pos--;
      return initializer();
    }
    fail(t.type === "end" ? "The code ends before this statement is finished." : `Unexpected “${t.value}”.`, t);
  }

  const globals = [];
  const functions = new Map();
  while (peek().type !== "end") {
    const line = peek().line;
    if (accept(";")) continue;
    checkWord();
    if (!startsType()) unknownType();
    if (!startsType()) {
      const t = peek();
      fail(`Unexpected “${t.value}”. Put commands inside setup() or loop().`);
    }
    const type = parseType();
    if (peek().type === "id" && is("(", 1) && type.type !== "LiquidCrystal_I2C") {
      const name = ident();
      eat("(");
      const params = [];
      if (is("void") && is(")", 1)) next();
      if (!is(")")) {
        do {
          const pt = parseType();
          const pname = peek().type === "id" ? ident() : `arg${params.length}`;
          if (accept("[")) { eat("]"); pt.array = true; }
          params.push({ name: pname, ...pt });
        } while (accept(","));
      }
      eat(")");
      if (accept(";")) continue;
      const body = block();
      functions.set(name, { name, params, body, type: type.type, line });
    } else {
      globals.push(declarationRest(type, line));
    }
  }
  if (!functions.has("setup")) throw new CodeError("Add a void setup() function.", 1);
  if (!functions.has("loop")) throw new CodeError("Add a void loop() function.", functions.get("setup").line);
  return { globals, functions };
}
