export const numberShadow = (value) => ({ shadow: { type: "math_number", fields: { NUM: value } } });

export const wait = (seconds) => ({ type: "wait", inputs: { S: numberShadow(seconds) } });

export const chain = (blocks) =>
  blocks.reduceRight((next, block) => ({ ...block, ...(next && { next: { block: next } }) }), null);

export const foreverProgram = (blocks) => ({
  blocks: {
    blocks: [{
      type: "start", x: 30, y: 30,
      next: { block: { type: "forever", inputs: { DO: { block: chain(blocks) } } } },
    }],
  },
});
