import { pin, highLow, dropdown, numberInput, bodyInput, statement } from "./fields.js";

const commonBlocks = [
  { type: "start", message0: "▶ when Arduino starts", nextStatement: null, colour: 40 },
  statement("forever", "forever %1 %2", [{ type: "input_dummy" }, bodyInput("DO")], 40),
  statement("wait", "wait %1 seconds", [numberInput("S")], 40),
  statement("set", "set pin %1 to %2", [pin(), highLow()], 210),
  { type: "read", message0: "digital pin %1 = %2", args0: [pin("PIN", 2), highLow()], output: "Boolean", colour: 130 },
  { type: "analog", message0: "analog pin %1", args0: [pin("PIN", 14)], output: "Number", colour: 190 },
  { type: "distance", message0: "distance cm trig %1 echo %2", args0: [pin("T", 7), pin("E", 6)], output: "Number", colour: 190 },
  statement("motor", "motor pins %1 %2 %3", [
    pin("A", 5), pin("B", 4),
    dropdown("D", [["forward", "1"], ["backward", "2"], ["stop", "0"]]),
  ], 120),
  statement("servo", "servo pin %1 angle %2", [pin("PIN", 9), numberInput("A")], 120),
  statement("print", "show on serial monitor %1", [numberInput("N")], 230),
];

const tips = {
  start: "Your program starts here. Snap blocks underneath.",
  forever: "Repeat the blocks inside again and again.",
  wait: "Wait for this many seconds before doing the next block.",
  print: "Show a value on the serial monitor.",
};

import { defineLogicBlocks } from "./logic.js";

export function defineBlocks(projectBlocks = []) {
  defineLogicBlocks();
  const all = [...commonBlocks, ...projectBlocks].map((d) => ({
    ...d,
    ...(d.tooltip || !tips[d.type] ? {} : { tooltip: tips[d.type] }),
  }));
  Blockly.defineBlocksWithJsonArray(all);
}
