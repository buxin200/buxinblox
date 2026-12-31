import { numberInput, bodyInput, statement } from "./fields.js";
import { numberShadow as n } from "./program.js";

export const COLORS = { control: 40, logic: 265, math: 160, variables: 20, advanced: 300 };

const bool = (name) => ({ type: "input_value", name, check: "Boolean" });
const value = (type, message0, args0, colour, output, tooltip) => ({
  type, message0, args0, colour, output, inputsInline: true, tooltip,
});
const listField = { type: "field_variable", name: "LIST", variableTypes: ["List"], defaultType: "List" };

const math = {
  bb_remainder: {
    message: "remainder of %1 ÷ %2", args: ["A", "B"], defaults: [7, 2],
    tip: "Divide the first number by the second and give what is left over.",
    sim: (a, b) => b === 0 ? 0 : a % b,
    code: "bbRemainder",
    helper: "float bbRemainder(float a, float b) {\n  return b == 0 ? 0 : fmod(a, b);\n}\n",
  },
  bb_random: {
    message: "random whole number from %1 to %2", args: ["A", "B"], defaults: [1, 10],
    tip: "Pick a whole number by chance. Both the first and last numbers can be picked.",
    sim: (a, b) => {
      const lo = Math.trunc(Math.min(a, b)), hi = Math.trunc(Math.max(a, b));
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    },
    code: "bbRandom",
    helper: "float bbRandom(float a, float b) {\n  long lo = (long)(a < b ? a : b);\n  long hi = (long)(a < b ? b : a);\n  return lo + random(hi - lo + 1);\n}\n",
  },
  bb_round: {
    message: "round %1", args: ["A"], defaults: [2.6],
    tip: "Give the nearest whole number.",
    sim: (a) => Math.sign(a) * Math.floor(Math.abs(a) + 0.5),
    code: "round",
  },
  bb_abs: {
    message: "absolute value of %1", args: ["A"], defaults: [-5],
    tip: "Make a negative number positive. Positive numbers stay the same.",
    sim: (a) => Math.abs(a),
    code: "fabs",
  },
  bb_min: {
    message: "smaller of %1 and %2", args: ["A", "B"], defaults: [3, 8],
    tip: "Give the smaller number.",
    sim: (a, b) => Math.min(a, b),
    code: "bbMin",
    helper: "float bbMin(float a, float b) {\n  return a < b ? a : b;\n}\n",
  },
  bb_max: {
    message: "larger of %1 and %2", args: ["A", "B"], defaults: [3, 8],
    tip: "Give the larger number.",
    sim: (a, b) => Math.max(a, b),
    code: "bbMax",
    helper: "float bbMax(float a, float b) {\n  return a > b ? a : b;\n}\n",
  },
  bb_map: {
    message: "map %1 from %2 to %3 into %4 to %5", args: ["A", "B", "C", "D", "E"], defaults: [50, 0, 100, 0, 255],
    tip: "Change a number from one range to another. For example, 50 in 0–100 becomes 127.5 in 0–255.",
    sim: (x, a, b, c, d) => b === a ? c : (x - a) * (d - c) / (b - a) + c,
    code: "bbMap",
    helper: "float bbMap(float x, float a, float b, float c, float d) {\n  return b == a ? c : (x - a) * (d - c) / (b - a) + c;\n}\n",
  },
  bb_limit: {
    message: "limit %1 between %2 and %3", args: ["A", "B", "C"], defaults: [120, 0, 100],
    tip: "Keep a number between a lowest and a highest value.",
    sim: (x, a, b) => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b)),
    code: "bbLimit",
    helper: "float bbLimit(float x, float a, float b) {\n  float lo = a < b ? a : b;\n  float hi = a < b ? b : a;\n  return x < lo ? lo : x > hi ? hi : x;\n}\n",
  },
};

export const LOOP_TYPES = ["forever", "controls_repeat_ext", "bb_repeat_until", "controls_whileUntil"];

export function defineLogicBlocks() {
  const defs = [
    {
      type: "bb_repeat_until", message0: "repeat until %1", args0: [bool("BOOL")],
      message1: "do %1", args1: [bodyInput("DO")],
      previousStatement: null, nextStatement: null, inputsInline: true, colour: COLORS.control,
      tooltip: "Repeat the blocks inside until the condition becomes true.",
    },
    statement("bb_wait_until", "wait until %1", [bool("BOOL")], COLORS.control, {
      tooltip: "Wait here until the condition becomes true.",
    }),
    {
      type: "bb_stop", message0: "stop program", previousStatement: null, colour: COLORS.control,
      tooltip: "Stop the program and turn off the lights and motors.",
    },
    {
      type: "bb_break", message0: "break loop", previousStatement: null, colour: COLORS.control,
      tooltip: "Leave the loop you are in and continue with the blocks after it.",
    },
    ...Object.entries(math).map(([type, m]) =>
      value(type, m.message, m.args.map(numberInput), COLORS.math, "Number", m.tip)),
    statement("bb_list_clear", "clear list %1", [listField], COLORS.advanced, {
      tooltip: "Remove every item from this list.",
    }),
    statement("bb_list_add", "add %1 to list %2", [numberInput("VALUE"), listField], COLORS.advanced, {
      tooltip: "Add a number to the end of the list. A list holds up to 20 numbers.",
    }),
    statement("bb_list_set", "set list %1 item %2 to %3", [listField, numberInput("INDEX"), numberInput("VALUE")], COLORS.advanced, {
      tooltip: "Change an item in the list. The first item is number 1.",
    }),
    statement("bb_list_remove", "remove from list %1 item %2", [listField, numberInput("INDEX")], COLORS.advanced, {
      tooltip: "Remove an item from the list. The first item is number 1.",
    }),
    value("bb_list_get", "list %1 item %2", [listField, numberInput("INDEX")], COLORS.advanced, "Number",
      "Read an item from the list. The first item is number 1."),
    value("bb_list_length", "length of list %1", [listField], COLORS.advanced, "Number",
      "Give how many items are in the list."),
  ];
  Blockly.defineBlocksWithJsonArray(defs);

  Blockly.Msg.NEW_VARIABLE = "Create variable";
  Blockly.Msg.VARIABLES_SET = "set %1 to %2";
  Blockly.Msg.MATH_CHANGE_TITLE = "change %1 by %2";
  Blockly.Msg.CONTROLS_REPEAT_TITLE = "repeat %1 times";
  Blockly.Msg.LOGIC_OPERATION_AND = "and";
  Blockly.Msg.LOGIC_OPERATION_OR = "or";
  Blockly.Msg.LOGIC_NEGATE_TITLE = "not %1";
  Blockly.Msg.LOGIC_BOOLEAN_TRUE = "true";
  Blockly.Msg.LOGIC_BOOLEAN_FALSE = "false";

  const tips = {
    controls_repeat_ext: "Do the blocks inside this many times.",
    controls_if: "If the condition is true, do the blocks inside.",
    logic_boolean: "A true or false value for decisions.",
    logic_compare: "Compare two values. The answer is true or false.",
    logic_operation: "And: both must be true. Or: at least one must be true.",
    logic_negate: "True becomes false, and false becomes true.",
    math_number: "A number you can put inside other blocks.",
    math_arithmetic: "Add, subtract, multiply or divide two numbers.",
    variables_set: "Store a value in a variable.",
    math_change: "Add this amount to a variable.",
    variables_get: "Read the value stored in this variable.",
  };
  const colours = {
    controls_repeat_ext: COLORS.control,
    controls_if: COLORS.control,
    logic_boolean: COLORS.logic, logic_compare: COLORS.logic,
    logic_operation: COLORS.logic, logic_negate: COLORS.logic,
    math_number: COLORS.math, math_arithmetic: COLORS.math,
    variables_set: COLORS.variables, math_change: COLORS.variables, variables_get: COLORS.variables,
  };
  for (const [type, colour] of Object.entries(colours)) {
    const def = Blockly.Blocks[type];
    if (!def || def.bbStyled) continue;
    const init = def.init;
    def.init = function () {
      init.call(this);
      this.setColour(colour);
      this.setTooltip(tips[type]);
    };
    def.bbStyled = true;
  }
}

const boolShadow = (v = true) => ({ shadow: { type: "logic_boolean", fields: { BOOL: v ? "TRUE" : "FALSE" } } });
const item = (type, inputs, fields) => ({
  kind: "block", type,
  ...(fields ? { fields } : {}),
  ...(inputs ? { inputs } : {}),
});

export function logicToolbox() {
  return {
    Control: [
      item("start"),
      item("forever"),
      item("controls_repeat_ext", { TIMES: n(3) }),
      item("bb_repeat_until", { BOOL: boolShadow(false) }),
      item("wait", { S: n(1) }),
      item("bb_wait_until", { BOOL: boolShadow(true) }),
      item("controls_if", { IF0: boolShadow(true) }),
      { ...item("controls_if", { IF0: boolShadow(true) }), extraState: { hasElse: true } },
      item("bb_stop"),
      item("bb_break"),
    ],
    Logic: [
      item("logic_boolean", null, { BOOL: "TRUE" }),
      item("logic_boolean", null, { BOOL: "FALSE" }),
      item("logic_operation", { A: boolShadow(true), B: boolShadow(true) }, { OP: "AND" }),
      item("logic_operation", { A: boolShadow(true), B: boolShadow(false) }, { OP: "OR" }),
      item("logic_negate", { BOOL: boolShadow(true) }),
      ...["EQ", "NEQ", "LT", "GT", "LTE", "GTE"].map((OP) => item("logic_compare", { A: n(1), B: n(2) }, { OP })),
    ],
    Math: [
      item("math_number", null, { NUM: 1 }),
      ...["ADD", "MINUS", "MULTIPLY", "DIVIDE"].map((OP, i) =>
        item("math_arithmetic", { A: n(i === 3 ? 6 : 2), B: n(i === 3 ? 2 : 3) }, { OP })),
      ...Object.entries(math).map(([type, m]) =>
        item(type, Object.fromEntries(m.args.map((a, i) => [a, n(m.defaults[i])])))),
    ],
  };
}

export function variableName(ws, id) {
  const all = ws.getVariableMap().getAllVariables();
  const used = new Set();
  for (const v of all) {
    const clean = String(v.name).replace(/[^a-zA-Z0-9_]/g, "_") || "value";
    const base = (v.type === "List" ? "list_" : "var_") + clean;
    let name = base, i = 2;
    while (used.has(name)) name = `${base}_${i++}`;
    used.add(name);
    if (v.getId() == id) return name;
  }
  return "var_missing";
}

export function mathExpression(b, ex) {
  const m = math[b.type];
  if (!m) return undefined;
  return m;
}

export function generateMath(b, ex, helpers) {
  const m = math[b.type];
  if (!m) return undefined;
  if (m.helper) helpers.set(m.code, m.helper);
  return `${m.code}(${m.args.map((a) => ex(b.getInputTargetBlock(a))).join(", ")})`;
}

export function simulateMath(b, ev, warn) {
  const m = math[b.type];
  if (!m) return undefined;
  const args = m.args.map((a) => Number(ev(b.getInputTargetBlock(a))));
  if (b.type === "bb_remainder" && args[1] === 0) warn?.("Cannot find a remainder when dividing by 0. The answer used is 0.");
  return m.sim(...args);
}

export const LIST_CAPACITY = 20;

export function listHelpers() {
  return `struct BBList {
  float items[${LIST_CAPACITY}];
  int size;
  void add(float v) { if (size < ${LIST_CAPACITY}) items[size++] = v; }
  float get(float i) { int k = (int)i - 1; return k >= 0 && k < size ? items[k] : 0; }
  void set(float i, float v) { int k = (int)i - 1; if (k >= 0 && k < size) items[k] = v; }
  void remove(float i) {
    int k = (int)i - 1;
    if (k < 0 || k >= size) return;
    for (int j = k; j < size - 1; j++) items[j] = items[j + 1];
    size--;
  }
};

`;
}

export function insideLoop(block) {
  for (let p = block.getParent(); p; p = p.getParent()) {
    if (!LOOP_TYPES.includes(p.type)) continue;
    const first = p.getInputTargetBlock("DO");
    if (first && first.getDescendants(false).includes(block)) return true;
  }
  return false;
}

export function logicIssues(ws) {
  const issues = [];
  for (const b of ws.getAllBlocks(false)) {
    if (b.getRootBlock().type !== "start" || !b.isEnabled()) continue;
    if (b.type === "bb_break" && !insideLoop(b)) {
      issues.push({ block: b, message: "Break loop must be inside a loop. Put it inside forever, repeat or repeat until.", level: "error" });
    }
    if (["bb_repeat_until", "bb_wait_until"].includes(b.type) && !b.getInputTargetBlock("BOOL")) {
      issues.push({ block: b, message: `“${b.type === "bb_wait_until" ? "Wait until" : "Repeat until"}” needs a condition. Add one from Logic or Sensors.`, level: "error" });
    }
    if (b.type === "controls_if") {
      for (let i = 0; b.getInput("IF" + i); i++) {
        if (!b.getInputTargetBlock("IF" + i)) {
          issues.push({ block: b, message: "This if block needs a condition. Add one from Logic or Sensors.", level: "warning" });
          break;
        }
      }
    }
  }
  return issues;
}
