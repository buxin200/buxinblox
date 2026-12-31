export default function build(k) {
  k.room(0xdce7ef, 0xc9a57d);
  k.box(16, 12, 0.4, 0x8ec5e8, 12, 16, -22.3);
  k.box(17, 0.8, 0.8, 0xffffff, 12, 15.5, -22);
  k.box(17, 0.8, 0.8, 0xffffff, 12, 28, -22);
  k.box(0.8, 13, 0.8, 0xffffff, 12, 15.5, -22);
  k.box(0.8, 13, 0.8, 0xffffff, 3.8, 15.5, -22);
  k.box(0.8, 13, 0.8, 0xffffff, 20.2, 15.5, -22);

  k.box(58, 2, 30, 0xa87850, 0, 0, 0);
  const board = Object.keys(k.items).find((p) => p.startsWith("board-"));
  k.at(board, -16, 2, 0, 0, 2);
  k.at("led", 10, 3.5, 0, 0, 3.2);
  k.light("led", 0xff4030);

  k.box(12, 1, 5, 0x315b8a, -18, 0, -19);
  k.box(11, 1, 4.5, 0xd9a441, -18, 1, -19);
  k.cyl(2, 1.6, 4, 0xece6d8, 24, 2, -10);
  k.wires({ breadboard: [10, 2, 0], scale: 3.4 });

  k.camera = { center: [0, 5, 0], size: 52, direction: [0.2, 0.85, 1] };
  k.updates.push(() => k.sky(k.value("room") / 100));
}
