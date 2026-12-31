import { field as F, input as V, operator, startBlock, outputPin } from "./program-reader.js";
import { simulateMath, insideLoop, LIST_CAPACITY } from "../blocks/logic.js";

export function createInterpreter(ws, project, io) {
  let run = 0, running = false, paused = false, vals = {};
  let stepping = false, waitingStep = false, releaseStep = null;
  let lists = {};
  let warned = new Set();
  const warn = (message) => {
    if (warned.has(message)) return;
    warned.add(message);
    io.warn?.(message);
  };

  const stepGate = async (me) => {
    if (!stepping || me !== run) return;
    waitingStep = true;
    io.onChange({ running, paused: true, stepping: true });
    await new Promise((resolve) => { releaseStep = resolve; });
    waitingStep = false;
    releaseStep = null;
  };

  const hooks = project.simulate || {};
  let lastHighlight = 0;

  const sleep = async (ms, me) => {
    if (io.advance) return io.advance(ms, { paused: () => paused, speed: io.speed, alive: () => me == run });
    do {
      await new Promise((r) => setTimeout(r, 20));
      if (!paused) ms -= 20 * io.speed();
    } while (ms > 0 && me == run);
  };

  function ev(b) {
    if (!b) return 0;
    const t = b.type;
    const custom = hooks.expression?.(b, ev);
    if (custom !== undefined) return custom;
    if (t == "math_number") return +F(b, "NUM");
    if (t == "variables_get") return vals[F(b, "VAR")] || 0;
    if (t == "read") return (io.testInput() ? "HIGH" : "LOW") == F(b, "V");
    if (t == "analog") return 512;
    if (t == "distance") return 100;
    if (t == "logic_negate") return !ev(V(b, "BOOL"));
    if (t == "logic_boolean") return F(b, "BOOL") === "TRUE";
    const m = simulateMath(b, ev, warn);
    if (m !== undefined) return m;
    if (t == "bb_list_get") {
      const list = lists[F(b, "LIST")] || [];
      return list[Math.trunc(Number(ev(V(b, "INDEX")))) - 1] ?? 0;
    }
    if (t == "bb_list_length") return (lists[F(b, "LIST")] || []).length;
    const x = ev(V(b, "A")), y = ev(V(b, "B"));
    if (operator(b) === "/" && Number(y) === 0) {
      warn("Cannot divide by 0. The answer used is 0.");
      return 0;
    }
    return {
      "+": x + y, "-": x - y, "*": x * y, "/": x / y, "^": x ** y,
      "==": x == y, "!=": x != y, "<": x < y, "<=": x <= y, ">": x > y, ">=": x >= y,
      "&&": x && y, "||": x || y,
    }[operator(b)];
  }

  async function exec(b, me) {
    for (; b && me == run; b = b.getNextBlock()) {
      if (!b.isEnabled()) continue;
      if (!io.advance || performance.now() - lastHighlight > 100) {
        lastHighlight = performance.now();
        ws.highlightBlock(b.id);
      }
      const t = b.type;
      if (stepping) ws.highlightBlock(b.id);
      io.highlight?.(b);
      const q = outputPin(b, project);
      if (q !== null) io.writePin(+q, F(b, "V") != "LOW");
      if (project.pinSystem && ["bb_light", "bb_light_toggle", "bb_light_brightness"].includes(t)) {
        project.pinSystem.simulateLight(b, ev, io);
      }
      hooks.statement?.(b, ev);
      if (t == "print") io.print(ev(V(b, "N")));
      if (t == "variables_set") vals[F(b, "VAR")] = ev(V(b, "VALUE"));
      if (t == "math_change") vals[F(b, "VAR")] = (vals[F(b, "VAR")] || 0) + ev(V(b, "DELTA"));
      if (t.startsWith("bb_list_")) {
        const id = F(b, "LIST");
        const list = lists[id] ||= [];
        if (t == "bb_list_clear") list.length = 0;
        else if (t == "bb_list_add") {
          if (list.length < LIST_CAPACITY) list.push(Number(ev(V(b, "VALUE"))));
          else warn(`This list is full. A list holds up to ${LIST_CAPACITY} numbers.`);
        } else if (t == "bb_list_set" || t == "bb_list_remove") {
          const k = Math.trunc(Number(ev(V(b, "INDEX")))) - 1;
          if (k >= 0 && k < list.length) {
            if (t == "bb_list_set") list[k] = Number(ev(V(b, "VALUE")));
            else list.splice(k, 1);
          } else warn("That item is not in the list. Choose an item number that exists, starting at 1.");
        }
      }
      if (t == "bb_stop") return "stop";
      if (t == "bb_break") {
        if (insideLoop(b)) return "break";
        warn("Break loop must be inside a loop.");
        return "stop";
      }
      if (stepping) {
        // Advance a moving robot briefly so each movement step is visible.
        if (io.advance && t !== "bb_set_pins") {
          await io.advance(t === "wait" ? Math.min(ev(V(b, "S")) * 1000, 1000) : 100,
            { paused: () => false, speed: () => 1, alive: () => me === run });
        }
        await stepGate(me);
      } else if (t !== "bb_set_pins") {
        await sleep(t == "wait" ? ev(V(b, "S")) * 1000 : io.stepMs ?? 100, me);
      }
      if (me !== run) return;
      if (t == "controls_if") {
        let branch = "ELSE";
        for (let i = 0; b.getInput("IF" + i); i++) {
          if (ev(V(b, "IF" + i))) { branch = "DO" + i; break; }
        }
        const result = await exec(V(b, branch), me);
        if (result) return result;
      }
      if (t == "bb_wait_until") {
        while (me == run && !ev(V(b, "BOOL"))) {
          await sleep(io.loopMs ?? 20, me);
        }
      }
      if (t == "controls_repeat_ext") {
        for (let i = 0; i < ev(V(b, "TIMES")) && me == run; i++) {
          const result = await exec(V(b, "DO"), me);
          if (result === "stop") return result;
          if (result === "break") break;
          if (!V(b, "DO")) await sleep(io.loopMs ?? 20, me);
        }
      }
      if (t == "forever" || t == "bb_repeat_until" || t == "controls_whileUntil") {
        const again = () => {
          if (t == "forever") return true;
          const condition = !!ev(V(b, "BOOL"));
          return t == "controls_whileUntil" && F(b, "MODE") === "WHILE" ? condition : !condition;
        };
        while (me == run && again()) {
          const result = await exec(V(b, "DO"), me);
          if (result === "stop") return result;
          if (result === "break") break;
          await sleep(io.loopMs ?? 20, me);
        }
      }
    }
  }

  function stop() {
    run++;
    paused = false;
    running = false;
    stepping = false;
    waitingStep = false;
    if (releaseStep) { const release = releaseStep; releaseStep = null; release(); }
    ws.highlightBlock(null);
    io.reset();
    io.onChange({ running, paused });
  }

  function fail(e, me) {
    if (me !== run) return;
    console.error(e);
    stop();
    io.warn?.("The program stopped because of a problem. Check your blocks and try again.");
  }

  // Returns false when there is no start block.
  function toggle() {
    const s = startBlock(ws);
    if (running) { stop(); return true; }
    if (!s) return false;
    stop();
    running = true;
    vals = {};
    lists = {};
    warned = new Set();
    io.reset();
    io.start?.();
    io.onChange({ running, paused });
    const me = run;
    exec(s, run).then((result) => {
      if (me === run && (stepping || result === "stop")) stop();
    }).catch((e) => fail(e, me));
    return true;
  }

  function togglePause() {
    if (!running) return;
    if (stepping) {
      stepping = false;
      paused = false;
      if (releaseStep) { const release = releaseStep; releaseStep = null; release(); }
      io.onChange({ running, paused });
      return;
    }
    paused = !paused;
    io.onChange({ running, paused });
  }

  function step() {
    if (!running) {
      const s = startBlock(ws);
      if (!s) return false;
      stop();
      running = true;
      stepping = true;
      vals = {};
      lists = {};
      warned = new Set();
      io.reset();
      io.start?.();
      io.onChange({ running, paused: false, stepping: true });
      const me = run;
      exec(s, me).then(() => {
        if (me === run) stop();
      }).catch((e) => fail(e, me));
      return true;
    }
    if (waitingStep && releaseStep) {
      const release = releaseStep;
      releaseStep = null;
      release();
    } else {
      stepping = true;
      paused = false;
    }
    return true;
  }

  return { toggle, togglePause, stop, step, isRunning: () => running };
}
