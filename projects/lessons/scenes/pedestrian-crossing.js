export default function build(k) {
  k.outdoor();
  k.box(76, 0.2, 18, 0x3d4248, 0, 0, -5);
  k.box(76, 1, 9, 0xc8c3b8, 0, 0, -18.5);
  k.box(76, 1, 9, 0xc8c3b8, 0, 0, 8.5);
  for (let i = 0; i < 7; i++) k.box(9, 0.05, 1.3, 0xf5f5f0, 0, 0.2, -12.8 + i * 2.6);
  for (const x of [-32, -24, -16, 16, 24, 32]) k.box(4.5, 0.05, 0.35, 0xf2d16b, x, 0.2, -5);
  k.box(0.5, 0.05, 8, 0xffffff, -7, 0.2, -9.5);

  const pole = k.at("traffic-light-pole", 9, 1, 6, -Math.PI / 2, 1);
  // Face the lights towards the camera and the approaching car.
  pole.rotation.y = -0.65;

  const buildings = [[-27, 0xc98f6b, 18], [-13, 0xd8c7a4, 23], [3, 0x9fb4c4, 16], [22, 0xb97d70, 21]];
  for (const [x, color, h] of buildings) {
    k.box(12, h, 6, color, x, 1, -25);
    k.box(12.6, 0.8, 6.6, 0x55585c, x, h + 1, -25);
    for (let y = 4; y < h - 1; y += 4.5) for (const dx of [-3.5, 0, 3.5])
      k.box(2, 2.6, 0.15, 0x456b82, x + dx, y, -21.9);
  }
  k.tree(33, -18, 13);
  k.tree(-33, 7, 12);

  const car = k.car(0x2f6fb0);
  car.rotation.y = Math.PI / 2;
  car.position.set(-22, 0.2, -9.5);
  k.start = () => { car.position.x = -22; };

  const person = k.person(0xe07b24, 12);
  k.movable = {
    object: person,
    drag(p) { k.set?.("person", (p.z + 18) / 27 * 100); },
  };

  k.bench({ "traffic-light-pole": [9, 1, 6, -0.65, 1] }, 20);
  // Terminal block at the foot of the traffic light: one + and one − for each light.
  k.box(9, 1.1, 2, 0x26364d, 9, 1, 11.5);
  k.posts = {};
  [["red", 0xef4444], ["yellow", 0xfacc15], ["green", 0x22c55e]].forEach(([c, color], i) => {
    const x = 6 + i * 3;
    k.box(2.6, 0.1, 0.6, color, x, 2.1, 12);
    for (const [pin, dx] of [["Long leg (+)", -0.7], ["Short leg (−)", 0.7]]) {
      k.cyl(0.3, 0.3, 0.3, 0xd9d9d9, x + dx, 2.1, 11.2);
      k.posts[`${c}|${pin}`] = new k.T.Vector3(x + dx, 2.4, 11.2);
    }
  });
  k.wires();

  k.lamps = { red: false, yellow: false, green: false };
  const controls = k.items["traffic-light-pole"].model.controls;
  k.writePin = (pin, on, level, settings) => {
    for (const c of ["red", "yellow", "green"]) {
      if (Number(settings.pin("bp_" + c + "_in")) === Number(pin)) {
        k.lamps[c] = !!on;
        controls["set" + c[0].toUpperCase() + c.slice(1)](!!on);
      }
    }
  };
  k.reset = () => {
    controls.allOff();
    k.lamps = { red: false, yellow: false, green: false };
  };
  k.status = () => {
    const active = ["red", "yellow", "green"].filter((c) => k.lamps[c]);
    return ["Traffic light: " + (active.join(", ") || "off")];
  };

  let crossing = 0;
  let wasRed = false;
  k.updates.push((dt) => {
    const red = k.lamps.red;
    if (red && !wasRed) crossing = 0.001;
    wasRed = red;
    let v = k.value("person");
    if (crossing > 0) {
      crossing += dt / 4;
      if (crossing >= 1) crossing = 1;
      v = crossing * 100;
      if (!red && crossing >= 1) crossing = 0;
    }
    person.position.set(0, v < 8 || v > 92 ? 1 : 0.2, -18 + v / 100 * 27);

    // The car stops before the crossing on yellow or red.
    const stop = k.lamps.red || k.lamps.yellow;
    if (!stop || car.position.x > -12) {
      car.position.x += dt * 6;
    } else {
      car.position.x = Math.min(Math.max(car.position.x, -15), car.position.x + dt * 6);
    }
    if (car.position.x > 36) car.position.x = -36;
  });
  k.changed = (id) => { if (id === "person") crossing = 0; };
  k.camera = { center: [0, 8, -1], size: 66, direction: [-0.25, 0.65, 1] };
}
