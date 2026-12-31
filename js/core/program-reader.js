export const field = (block, name) => block.getFieldValue(name);
export const input = (block, name) => block.getInputTargetBlock(name);

export const OPERATORS = {
  ADD: "+", MINUS: "-", MULTIPLY: "*", DIVIDE: "/", POWER: "^",
  EQ: "==", NEQ: "!=", LT: "<", LTE: "<=", GT: ">", GTE: ">=",
  AND: "&&", OR: "||",
};

export const operator = (block) => OPERATORS[field(block, "OP")];

export const startBlock = (ws) => ws.getBlocksByType("start")[0];

// Returns the pin a digital-output block writes to, or null for other blocks.
export function outputPin(block, project) {
  if (block.type === "set") return field(block, "PIN");
  return project.outputPin(block);
}
