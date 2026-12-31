import { ELECTRONICS } from "../electronics-defs.js";

export default {
  id: "resistor",
  name: "Resistor",
  category: "power",
  explain: "Limits the current so an LED stays safe. Use about 220 ohms with a 5 V board.",
  safety: ["An LED without a resistor can burn out."],
  blocks: ["turn LED through resistor"],
  version: 1,
  power: {},
  pins: [
    { name: "a", kind: "passive" },
    { name: "b", kind: "passive" },
  ],
  mounts: [],
  needs: [],
  ohms: 220,
  hasModel: true,
  builder: { role: "electronics", place: "mount", signals: ELECTRONICS.resistor.signals },
};
