export const pin = (name = "PIN", value = 12) =>
  ({ type: "field_number", name, value, min: 0, max: 39, precision: 1 });

export const highLow = (name = "V") =>
  ({ type: "field_dropdown", name, options: [["HIGH", "HIGH"], ["LOW", "LOW"]] });

export const dropdown = (name, options) => ({ type: "field_dropdown", name, options });

export const numberInput = (name) => ({ type: "input_value", name, check: "Number" });

export const bodyInput = (name) => ({ type: "input_statement", name });

export const statement = (type, message0, args0, colour, extra = {}) => ({
  type, message0, args0, colour,
  previousStatement: null, nextStatement: null, inputsInline: true,
  ...extra,
});
