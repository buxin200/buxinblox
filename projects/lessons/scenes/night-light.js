export default function build(k) {
  k.room(0xd9e2ec, 0xa77d59);

  // Window with a sky that changes with the light.
  const skyMat = new k.T.MeshBasicMaterial({ color: 0x8ecdf2 });
  const windowPane = new k.T.Mesh(new k.T.PlaneGeometry(20, 16), skyMat);
  windowPane.position.set(8, 21, -22.4);
  k.root.add(windowPane);
  k.box(21.5, 1, 1, 0xffffff, 8, 12.5, -22);
  k.box(21.5, 1, 1, 0xffffff, 8, 29, -22);
  k.box(1, 17, 1, 0xffffff, -2.5, 12.5, -22);
  k.box(1, 17, 1, 0xffffff, 18.5, 12.5, -22);
  k.box(0.6, 16, 0.6, 0xffffff, 8, 13, -22);
  k.box(20, 0.6, 0.6, 0xffffff, 8, 20.7, -22);
  k.box(3, 19, 0.8, 0x8c6bb1, -4.5, 11.5, -21.5);
  k.box(3, 19, 0.8, 0x8c6bb1, 20.5, 11.5, -21.5);

  const sun = new k.T.Mesh(new k.T.CircleGeometry(2.2, 32), new k.T.MeshBasicMaterial({ color: 0xffe066 }));
  sun.position.set(13, 25, -22.3);
  k.root.add(sun);
  const moon = new k.T.Mesh(new k.T.CircleGeometry(1.8, 32), new k.T.MeshBasicMaterial({ color: 0xf1f0d8 }));
  moon.position.set(3, 25, -22.3);
  k.root.add(moon);

  // Bed
  k.box(18, 3, 26, 0x79543a, -20, 1, -8);
  k.box(17, 3, 25, 0xf4f0e6, -20, 4, -8);
  k.box(17.2, 1, 16, 0x3f72a8, -20, 7, -3.5);
  k.box(11, 1.5, 5, 0xffffff, -20, 7, -17);
  k.box(19, 12, 1.5, 0x6b482f, -20, 0, -21.5);
  k.box(30, 0.1, 20, 0xb56576, 8, 0, -9);

  // Bedside table
  k.bench({ board: [-20, 1.5, 14, 0, 1.5], ldr: [18, 1.5, 14, 0, 2], led: [0, 1.5, 14, 0, 2.5] }, 14);

  // Lamp shade above the LED
  const lamp = k.group(k.root, 0, 0, 14);
  const shade = k.mesh(new k.T.CylinderGeometry(3, 5.5, 5, 32, 1, true), 0xfff1cc, 0, 12, 0, lamp,
    { side: k.T.DoubleSide, transparent: true, opacity: 0.55 });
  shade.castShadow = false;
  k.cyl(0.25, 0.25, 12, 0x555555, 0, 1.5, -5.5, lamp);
  k.box(0.3, 0.3, 5.5, 0x555555, 0, 13.5, -2.75, lamp);
  k.afterPlug = () => { lamp.position.x = k.items.led.holder.position.x; };
  k.light("led", 0xffd36b);
  k.wires({ breadboard: [0, 1.5, 14], scale: 1.9 });

  k.updates.push(() => {
    const v = k.value("light") / 100;
    k.sky(v);
    skyMat.color.set(0x101a38).lerp(new k.T.Color(0x8ecdf2), v);
    sun.visible = v >= 0.3;
    moon.visible = v < 0.3;
  });
  k.camera = { center: [0, 10, 0], size: 62, direction: [0.3, 0.55, 1] };
}
