// Draws the 3D wires and breadboard in a project scene from the shared connection list.
import { BOARD_PARTS } from "../../js/core/robot.js";
import { boardPinSpot } from "../../js/core/board-pins.js";
import { breadboardPlan, isWire } from "../../js/core/connections.js";
import { loadElectronics } from "../../parts/electronics-kit.js";

// Pin names on the 3D models, for the names used in the connection list.
const MODEL_PINS = {
  "Long leg (+)": "Anode (+)", "Short leg (−)": "Cathode (-)",
  "Red (+)": "5V (red)", "Brown (GND)": "GND (brown)", "Orange (signal)": "Signal (orange)",
  "+": "+ (positive)", "−": "- (negative)",
  "1": "1 (ON side)", "3": "3 (OFF side)",
};
const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9+-]/g, "");

export function findModelPin(pins, name) {
  const want = plain(MODEL_PINS[name] || name);
  return pins.find((p) => plain(p.name) === want) || pins.find((p) => plain(p.name).startsWith(want)) || null;
}

// The Uno prints its digital pins on the back edge. The Nano and ESP32 print their left row there.
export function findBoardPin(pins, board, end) {
  const spot = boardPinSpot(board, end);
  if (!spot) return null;
  const back = board === "uno" ? spot.side === "right" : spot.side === "left";
  const row = pins.filter((p) => !p.name.startsWith("ICSP") && (p.position.z < 0) === back);
  const index = board === "uno" && spot.side === "bottom" ? spot.index + 8 : spot.index;
  return row[index]?.name === spot.name ? row[index] : null;
}

export async function createSceneWires(k, place, { breadboard = null, scale = 2.2 } = {}) {
  const { T, root, items, project } = k;
  const [BB, R, N] = [await loadElectronics("breadboard"), await loadElectronics("resistor"), await loadElectronics("npn")];
  let group = null;
  let trash = [];
  let turn = 0;
  let shelf = null;
  const benchZ = k.benchZ ?? 14;
  const home = new Map(); // Where parts stand when they are away from the breadboard.
  const camera = { center: [...k.camera.center], size: k.camera.size };

  async function useBoard(board) {
    const id = BOARD_PARTS[board];
    const old = items.board;
    if (!id || !old || items[id] === old) return;
    const mod = await import(new URL(`../../parts/${id}/model.js`, import.meta.url).href);
    if (items[id] === items.board) return;
    const model = mod.createModel(T);
    model.object.scale.setScalar(5);
    const holder = new T.Group();
    holder.userData.mount = "board";
    const { x, y, z } = old.holder.position;
    place(holder, model.object, x, y, z, old.holder.scale.x);
    holder.rotation.copy(old.holder.rotation);
    root.remove(old.holder);
    old.model.dispose?.();
    for (const key of Object.keys(items)) if (items[key] === old) delete items[key];
    items[id] = items.board = { holder, model };
  }

  const world = (object, position) => object.localToWorld(position.clone());
  const pinsOf = (it) => it.model.main || it.model;

  async function update() {
    const mine = ++turn;
    const board = project.connectionBoard || project.built.board;
    const list = project.connections || [];
    await useBoard(board);
    if (mine !== turn) return;
    if (group) root.remove(group);
    trash.forEach((o) => o.dispose());
    trash = [];
    group = new T.Group();
    group.name = "lessonWires";
    root.add(group);
    const keep = (o) => { trash.push(o); return o; };
    const paint = (color, extra = {}) => keep(new T.MeshStandardMaterial({ color, roughness: 0.6, ...extra }));
    const block = (w, h, d, color, x, y, z, parent = group) => {
      const m = new T.Mesh(keep(new T.BoxGeometry(w, h, d)), paint(color));
      m.position.set(x, y + h / 2, z);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    for (const [it, h] of home) {
      it.holder.position.copy(h.position);
      it.holder.rotation.copy(h.rotation);
      it.holder.scale.copy(h.scale);
    }

    // Breadboards stand on a shelf in front of the workbench unless the scene gives a place.
    const plan = breadboardPlan(list);
    const boards = [];
    const width = 8.3 * scale, depth = 5.5 * scale;
    for (let i = 0; i < (plan?.boards || 0); i++) {
      const main = BB.createModel(T);
      keep(main);
      main.object.scale.setScalar(5 * scale);
      const [x, y, z] = breadboard || [0, 1.5, benchZ + 6.5 + depth / 2 + 0.7];
      const dx = (i - (plan.boards - 1) / 2) * (width + 1.5);
      if (!breadboard) block(width + 1.5, 1.5, depth + 1.4, 0x8d6543, x + dx, 0, z);
      main.object.position.set(x + dx, y, z);
      group.add(main.object);
      main.object.updateMatrixWorld(true);
      boards.push(main);
    }
    const hole = (bb, name) => {
      const p = boards[bb - 1].pins.find((q) => q.name === name);
      return p ? world(boards[bb - 1].object, p.position) : null;
    };
    if (plan && !breadboard) {
      k.camera.center = [camera.center[0], camera.center[1], camera.center[2] + 6];
      k.camera.size = camera.size + 14;
    } else {
      k.camera.center = camera.center;
      k.camera.size = camera.size;
    }
    // Show the whole scene again when the breadboard appears or goes away.
    if (shelf !== null && shelf !== !!plan) k.home?.();
    shelf = !!plan;

    // Turns and moves a part so its two named pins stand in the two holes.
    const plug = (outer, model, a, b, ha, hb) => {
      outer.rotation.y = 0;
      outer.updateMatrixWorld(true);
      const pa = findModelPin(model.pins, a), pb = findModelPin(model.pins, b);
      if (!pa || !pb || !ha || !hb) return;
      let A = world(model.object, pa.position), B = world(model.object, pb.position);
      outer.rotation.y = Math.atan2(A.z - B.z, B.x - A.x) - Math.atan2(ha.z - hb.z, hb.x - ha.x);
      outer.rotation.y = -outer.rotation.y;
      outer.updateMatrixWorld(true);
      A = world(model.object, pa.position);
      B = world(model.object, pb.position);
      outer.position.add(ha.clone().add(hb).multiplyScalar(0.5)).sub(A.add(B).multiplyScalar(0.5));
      outer.updateMatrixWorld(true);
    };
    const partOf = (id) => items[id] || (id.startsWith("elec-") ? items[id.slice(5)] : null);
    const led = items.led;
    if (led?.model.resistor) led.model.resistor.object.visible = !plan?.parts.some((p) => p.part === "resistor" && p.ohms === 220);
    for (const p of plan?.parts || []) {
      const at = (pin) => hole(p.bb, p.pins[pin]);
      if (p.part === "resistor") {
        const m = R.createModel(T);
        keep(m);
        m.object.scale.setScalar(5 * scale);
        group.add(m.object);
        plug(m.object, m, "Lead 1", "Lead 2", at("lead 1"), at("lead 2"));
      } else if (p.part === "led" || p.part === "button") {
        const it = partOf(p.id);
        if (!it) continue;
        if (!home.has(it)) home.set(it, { position: it.holder.position.clone(), rotation: it.holder.rotation.clone(), scale: it.holder.scale.clone() });
        it.holder.scale.setScalar(scale);
        const ends = p.part === "led" ? ["Long leg (+)", "Short leg (−)"] : ["A1", "A2"];
        plug(it.holder, pinsOf(it), ends[0], ends[1], at(ends[0]), at(ends[1]));
        if (p.part === "button") {
          // Centre the body between its four holes.
          const c = ["A1", "A2", "B1", "B2"].map(at).reduce((s, q) => s.add(q), new T.Vector3()).multiplyScalar(0.25);
          const now = ["A1", "A2", "B1", "B2"].map((n) => world(pinsOf(it).object, findModelPin(pinsOf(it).pins, n).position))
            .reduce((s, q) => s.add(q), new T.Vector3()).multiplyScalar(0.25);
          it.holder.position.add(c).sub(now);
          it.holder.updateMatrixWorld(true);
        }
        const light = k.lights?.[p.part];
        if (light) light.position.copy(it.holder.position).add(new T.Vector3(0, 5, 0));
      } else if (p.part === "npn") {
        const m = N.createModel(T);
        keep(m);
        m.object.scale.setScalar(5 * scale);
        group.add(m.object);
        plug(m.object, m, "Emitter", "Collector", at("Emitter"), at("Collector"));
      } else if (p.part === "shifter") {
        const spots = Object.keys(p.pins).map(at);
        const box = new T.Box3().setFromPoints(spots);
        const c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3());
        const u = 0.254 * scale;
        block(s.x + u, u * 0.5, s.z + u, 0x4338ca, c.x, c.y + u, c.z);
        for (const q of spots) block(u * 0.3, u * 1.9, u * 0.3, 0xd9a520, q.x, q.y, q.z);
      }
    }
    k.afterPlug?.();
    root.updateMatrixWorld(true);

    const anchor = (e) => {
      if (e.id === "board") {
        const it = items.board;
        const p = it && findBoardPin(it.model.pins, board, e);
        return p ? world(it.model.object, p.position) : null;
      }
      const post = k.posts?.[`${e.id}|${e.pin}`];
      if (post) return post.clone();
      const it = partOf(e.id);
      const p = it && findModelPin(pinsOf(it).pins || [], e.pin);
      return p ? world(pinsOf(it).object, p.position) : null;
    };

    const jumper = new Map((plan?.jumpers || []).map((j) => [j.id, j]));
    k.wireProblems = [];
    let n = 0;
    for (const c of list.filter(isWire)) {
      const j = jumper.get(c.id);
      if (!j && plan?.text.has(c.id)) continue; // The two pins share a breadboard row.
      const a = j ? hole(j.bb, j.from) : anchor(c.from);
      const b = j ? (j.to ? hole(j.bbTo, j.to) : anchor(j.out)) : anchor(c.to);
      if (!a || !b) { k.wireProblems.push(c.label); continue; }
      const far = a.distanceTo(b);
      const h = Math.max(a.y, b.y) + Math.min(5, 0.8 + far * 0.09) + (n % 6) * 0.3;
      const p1 = a.clone().lerp(b, 0.12), p2 = a.clone().lerp(b, 0.88);
      p1.y = p2.y = h;
      const curve = new T.CatmullRomCurve3([a, new T.Vector3(a.x, a.y + (h - a.y) * 0.5, a.z), p1, p2, new T.Vector3(b.x, b.y + (h - b.y) * 0.5, b.z), b]);
      const m = new T.Mesh(keep(new T.TubeGeometry(curve, 36, 0.11, 6, false)), paint(c.colour));
      m.name = c.label;
      m.userData.wire = c.id;
      m.castShadow = true;
      group.add(m);
      n++;
    }
    k.wireCount = n;
  }

  return update;
}
