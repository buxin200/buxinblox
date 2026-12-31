import { createBoardModel } from "../board-detail.js";
import { buildDetailedBoard } from "../board-shape.js";

export function createModel(T) {
  return createBoardModel(T, BOARD, "board-uno");
}

export function build(ctx, instance, host) {
  return buildDetailedBoard(ctx, instance, host, createModel);
}

function BOARD(k) {
  const { pcb, smd, chip, led, button, female, icsp, silk, traces, text, part, box, cyl, tin, steel, black, tan, gold, red, hole } = k;
  const X = e => (e - 1350) * 0.0254, Z = e => -(e - 1050) * 0.0254, T = 2.4, y = T + 1.6;
  const holes = [[550, 100], [600, 2000], [2600, 1400], [2600, 300]].map(([a, b]) => [X(a), Z(b), 1.6]);
  pcb([[0, 0], [0, 2100], [2540, 2100], [2600, 2040], [2600, 1590], [2700, 1490], [2700, 240], [2600, 140], [2600, 0]]
    .map(([a, b]) => [X(a), Z(b)]), 0x00747c, T, holes);
  const high = ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'];
  const low = ['7', '~6', '~5', '4', '~3', '2', 'TX→1', 'RX←0'];
  const pow = ['NC', 'IOREF', 'RESET', '3.3V', '5V', 'GND', 'GND', 'VIN'], an = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  female(high, X(740), Z(2000), y); female(low, X(1800), Z(2000), y);
  female(pow, X(1100), Z(100), y); female(an, X(2000), Z(100), y);
  const usb = part('usb'); box(16, 10.9, 12, steel, X(65), y, Z(1485), usb);
  box(0.2, 7.6, 8.4, hole, X(65) - 8.02, y + 1.6, Z(1485), usb); box(0.3, 3.4, 5.6, k.M(0xeeeeee), X(65) - 8.05, y + 3.7, Z(1485), usb);
  const jack = part('jack'); box(14, 11, 9, black, X(188), y, Z(300), jack);
  const barrel = cyl(3.2, 0.2, hole, 0, 0, 0, jack); barrel.rotation.z = Math.PI / 2; barrel.position.set(X(188) - 7.05, y + 6.5, Z(300));
  const nose = cyl(1.05, 0.3, steel, 0, 0, 0, jack); nose.rotation.z = Math.PI / 2; nose.position.set(X(188) - 7.2, y + 6.5, Z(300));
  chip(X(1825), Z(650), y + 3.2, 35, 7, 3.4, 'ATMEL ATMEGA328P-PU', 2, 14);
  const sock = part('socket'); box(35.5, 3.2, 10, black, X(1825), y, Z(650), sock);
  chip(X(850), Z(1450), y, 5, 5, 0.9, '16U2');
  const xt = part('crystal'); box(10, 3.4, 4.2, steel, X(1500), y, Z(1180), xt); 
  chip(X(640), Z(690), y, 6.5, 3.5, 1.6, '1117-5.0', 2, 3);
  for (const e of [650, 930]) { const p = part('cap'); box(6.6, 0.8, 6.6, black, X(e), y, Z(380), p);
    cyl(3.1, 5.4, tin, X(e), y + 0.8, Z(380), p); box(1.6, 0.05, 5, black, X(e) + 1.9, y + 6.2, Z(380), p); }
  button(X(240), Z(1930), y, 6, red);
  icsp(X(2555), Z(1100), y, true, true); icsp(X(740), Z(1760), y, false, false);
  led('builtin', X(1120), Z(1600), y, 0xffa31a); led(null, X(1120), Z(1400), y, 0xffa31a); led(null, X(1120), Z(1270), y, 0xffa31a);
  led('power', X(2320), Z(1450), y, 0x35ff55);
  for (let i = 0; i < 8; i++) { smd(X(1400 + i * 110), Z(1500), y, true, i % 2 ? tan : black); smd(X(1400 + i * 110), Z(930), y, true, i % 3 ? black : tan); }
  for (let i = 0; i < 4; i++) smd(X(560 + i * 90), Z(1180), y, true, tan);
  silk(69, 54, y + 0.02, c => {
    traces(c, 66, 50, 'rgba(120,220,215,.3)');
    const row = (l, x0, z, dir) => l.forEach((s, i) => text(c, s, X(x0) + i * 2.54, z + dir * (2.9), 1.15, -Math.PI / 2));
    row(high, 740, Z(2000), 1); row(low, 1800, Z(2000), 1); row(pow, 1100, Z(100), -1); row(an, 2000, Z(100), -1);
    text(c, 'ARDUINO', X(1800), Z(1330), 4); text(c, 'UNO', X(2150), Z(1150), 3.4);
    text(c, 'DIGITAL (PWM~)', X(1700), Z(1700), 1.4); text(c, 'POWER', X(1450), Z(330), 1.4); text(c, 'ANALOG IN', X(2250), Z(330), 1.4);
    [['L', 1600], ['TX', 1400], ['RX', 1270]].forEach(([s, e]) => text(c, s, X(1000), Z(e), 1.2));
    text(c, 'ON', X(2320), Z(1550), 1.2); text(c, 'ICSP', X(2420), Z(1330), 1.1); text(c, 'RESET', X(440), Z(1930), 1);
  });
}
