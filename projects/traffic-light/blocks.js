import { dropdown, statement } from "../../js/blocks/fields.js";
import { wait, foreverProgram } from "../../js/blocks/program.js";

export const definitions = [
  statement("light", "turn %1 light %2", [
    dropdown("C", [["red", "red"], ["yellow", "yellow"], ["green", "green"]]),
    dropdown("V", [["on", "HIGH"], ["off", "LOW"]]),
  ], 210),
];

export const toolbox = [];
export const categories = [{ name: "Lights", colour: 210, blocks: ["light"] }];

// Maps a project block to the name of the pin it drives.
export function outputName(block) {
  return block.type === "light" ? block.getFieldValue("C") : null;
}

const light = (C, V) => ({ type: "light", fields: { C, V } });

export const example = foreverProgram(
  [["red", 5], ["green", 5], ["yellow", 2]].flatMap(([c, s]) => [light(c, "HIGH"), wait(s), light(c, "LOW")]),
);
