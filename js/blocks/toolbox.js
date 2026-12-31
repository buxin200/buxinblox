import { numberShadow as n } from "./program.js";
import { logicToolbox, COLORS } from "./logic.js";

const block = (type, inputs) => ({ kind: "block", type, inputs });
const category = (name, colour, contents) => ({ kind: "category", name, colour: "" + colour, contents });

// projectEntries: [{ category, after, type }]
export function buildToolbox(projectEntries = [], projectCategories = [], customOnly = false) {
  const contents = [
    category("Control", 40, [block("start"), block("forever"), block("controls_repeat_ext", { TIMES: n(3) }), block("wait", { S: n(1) })]),
    category("Logic", 265, [
      block("controls_if"),
      { kind: "block", type: "controls_if", extraState: { hasElse: true } },
      block("logic_compare", { A: n(1), B: n(1) }),
      block("logic_operation"),
      block("logic_negate"),
    ]),
    category("Math", 160, [block("math_number"), block("math_arithmetic", { A: n(1), B: n(1) })]),
    category("Input/Output", 210, [block("set"), block("read")]),
    category("Sensors", 190, [block("analog"), block("distance")]),
    category("Motors", 120, [block("motor"), block("servo", { A: n(90) })]),
    category("Display", 230, [block("print", { N: n(1) })]),
    { kind: "category", name: "Variables", colour: "20", custom: "VARIABLE" },
  ];

  for (const entry of projectEntries) {
    const list = contents.find((c) => c.name === entry.category).contents;
    const index = list.findIndex((item) => item.type === entry.after);
    list.splice(index < 0 ? list.length : index + 1, 0, block(entry.type));
  }
  if (customOnly) {
    for (let i = contents.length - 1; i >= 0; i--) {
      if (["Sensors", "Motors", "Input/Output"].includes(contents[i].name)) contents.splice(i, 1);
    }
  }
  const logic = logicToolbox();
  for (const c of contents) {
    if (logic[c.name]) {
      const extra = projectEntries.filter((e) => e.category === c.name).map((e) => block(e.type));
      c.contents = [...logic[c.name], ...extra];
    }
    if (c.name === "Variables") c.custom = "BB_VARIABLES";
  }
  contents.push({ kind: "category", name: "Advanced", colour: String(COLORS.advanced), custom: "BB_LISTS" });
  const own = projectCategories.map((c) => category(c.name, c.colour, c.blocks.map((b) => (typeof b === "string" ? block(b) : b))));
  return { kind: "categoryToolbox", contents: [...own, ...contents] };
}
