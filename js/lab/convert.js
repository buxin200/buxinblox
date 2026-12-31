// Changes a program from the first Breadboard Lab, which had its own blocks, to the shared BuxinBlox format.
import { chain, numberShadow, wait } from "../blocks/program.js";
import { pinLabel } from "../core/pin-blocks.js";

const count = (list) => list.reduce((n, b) => n + 1 + (b.body ? count(b.body) : 0), 0);

// circuit gives the parts and wires of the same saved circuit. Returns { program, report }.
export function convertProgram(old, circuit) {
  const report = [];
  const say = (text) => { if (!report.includes(text)) report.push(text); };
  const groups = circuit.groups(), board = circuit.boardId();
  const label = (pin) => pinLabel(board, pin);
  const outputs = new Set(), inputs = new Set();
  const look = (list) => { for (const b of list) { if (b.t === "mode") (b.val === "OUTPUT" ? outputs : inputs).add(b.pin); if (b.body) look(b.body); } };
  look(old);
  const usable = (pin, name) => {
    if (pin <= 39) return true;
    say(`A “${name}” block used pin ${pin}. This pin does not exist, so the block was left out.`);
    return false;
  };

  function write(b) {
    if (!usable(b.pin, "pin on/off")) return [];
    if (!outputs.has(b.pin)) say(`Pin ${label(b.pin)} was never set to OUTPUT, so it did nothing before. It works as an output now.`);
    const on = b.val === "HIGH";
    const users = groups.filter((g) => g.pins.some((p) => p.wired === b.pin));
    if (users.length > 1) say(`Pin ${label(b.pin)} is wired to ${users.map((g) => g.label).join(" and ")}. Its blocks became “set pin” blocks, which switch all of them.`);
    const g = users.length === 1 ? users[0] : null, part = g?.pins[0].part;
    if (g?.light) return [{ type: "bb_light", fields: { L: g.id, V: b.val } }];
    if (part === "buzzer") return [{ type: `bb_elec_buzzer_switch_robot_${g.id}`, fields: { V: b.val } }];
    if (part === "relay") {
      say("The relay now works like the BuxinBlox relay module, which turns on when its IN pin is LOW. Your blocks still say on and off as before, and the Arduino code sends the matching signal.");
      return [{ type: `bb_elec_relay_switch_robot_${g.id}`, fields: { V: on ? "HIGH" : "LOW" } }];
    }
    return [{ type: "set", fields: { PIN: b.pin, V: b.val } }];
  }

  function convert(list) {
    const out = [];
    list.forEach((b, i) => {
      if (b.t === "mode" && b.val === "INPUT") say(`“pin ${label(b.pin)} mode INPUT” has no matching block. Blocks that read a pin set INPUT by themselves.`);
      if (b.t === "write") out.push(...write(b));
      if (b.t === "wait") out.push(wait(b.ms / 1000));
      if (b.t === "servo" && usable(b.pin, "turn servo")) {
        const users = groups.filter((x) => x.pins[0].part === "servo" && x.pins[0].wired === b.pin);
        out.push(users.length === 1
          ? { type: `bb_elec_servo_angle_robot_${users[0].id}`, inputs: { N: numberShadow(b.angle) } }
          : { type: "servo", fields: { PIN: b.pin }, inputs: { A: numberShadow(b.angle) } });
      }
      if (b.t === "repeat" || b.t === "forever") {
        const body = chain(convert(b.body));
        out.push({
          type: b.t === "repeat" ? "controls_repeat_ext" : "forever",
          inputs: { ...(b.t === "repeat" ? { TIMES: numberShadow(b.n) } : {}), ...(body ? { DO: { block: body } } : {}) },
        });
        if (b.t === "forever" && i < list.length - 1) {
          const rest = list.slice(i + 1).filter((x) => x.t !== "mode");
          if (rest.length) say("Some blocks came after “forever”, so they never ran. They still never run.");
        }
      }
    });
    return out;
  }

  const main = chain(convert(old));
  return {
    program: { blocks: { blocks: [{ type: "start", x: 30, y: 30, ...(main ? { next: { block: main } } : {}) }] } },
    report, total: count(old),
  };
}
