import { createBoardModel } from "../board-detail.js";
import { buildDetailedBoard } from "../board-shape.js";

export function createModel(T) {
  return createBoardModel(T, BOARD, "board-esp32");
}

export function build(ctx, instance, host) {
  return buildDetailedBoard(ctx, instance, host, createModel);
}

function BOARD(k) {
  const { pcb, smd, chip, led, button, male, silk, traces, text, part, box, decal, steel, hole, tan, black, gold, tin, M } = k;
  const T = 8.5, y = T + 1.6;
  pcb([[-25.75, -14.1], [25.75, -14.1], [25.75, 14.1], [-25.75, 14.1]], 0x141618, T,
    [-23.2, 23.2].flatMap(x => [-11.6, 11.6].map(z => [x, z, 1.5])));
  const j1 = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'];
  const j2 = ['3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'];
  male(j1, -17.78, -12.7, T); male(j2, -17.78, 12.7, T);
  const mod = part('wroom'); box(25.5, 0.8, 18, M(0x0e1012, 0.2, 0.4), 13, y, 0, mod);
  box(18, 2.3, 16, steel, 9.6, y + 0.8, 0, mod);
  for (let i = 0; i < 14; i++) for (const s of [-1, 1]) box(0.8, 0.82, 0.3, gold, 1.5 + i * 1.27, y, s * 9, mod);
  for (let i = 0; i < 6; i++) { // meander antenna
    box(0.5, 0.05, 13 / 6, gold, i % 2 ? 24.6 : 20.4, y + 0.8, -5.42 + i * 13 / 6, mod);
    box(4.7, 0.05, 0.5, gold, 22.5, y + 0.8, -6.5 + i * 13 / 6, mod);
  }
  decal(18, 16, 9.6, y + 3.12, 0, c => {
    ['ESP32-WROOM-32', 'ESPRESSIF', 'Wi-Fi + Bluetooth'].forEach((s, i) => text(c, s, 9, 5 + i * 3, i ? 1.3 : 1.7, 0, '#333940'));
  }, mod);
  const usb = part('usb'); box(5.6, 2.7, 7.6, steel, -23.9, y, 0, usb); box(0.2, 1.4, 6, hole, -26.72, y + 0.7, 0, usb);
  button(-22, -7.4, y, 4, black); button(-22, 7.4, y, 4, black);
  chip(-13, -2, y, 5, 5, 0.9, 'CP2102', 4, 7);
  chip(-13, 6, y, 6.5, 3.5, 1.6, 'AMS1117', 2, 3);
  const d = part('diode'); box(4.2, 1.8, 2.4, black, -18.6, y, 0, d); box(0.6, 1.85, 2.45, tin, -20, y, 0, d);
  led('power', -5, -4, y, 0xff2a20); led('builtin', -5, 4, y, 0x2a7bff);
  for (const x of [-8.2, -3, -1.3]) for (const z of [-6.5, -1.5, 1.5, 6.5]) smd(x, z, y, true, z > 0 ? tan : black);
  silk(51.5, 28.2, y + 0.02, c => {
    traces(c, 42, 18, 'rgba(190,190,200,.16)');
    [[j1, -10.4], [j2, 10.4]].forEach(([l, z]) => l.forEach((s, i) => text(c, s, -17.78 + i * 2.54, z, 1.05, -Math.PI / 2)));
    text(c, 'EN', -18.6, -7.4, 1.1, -Math.PI / 2); text(c, 'BOOT', -18.6, 7.4, 1.1, -Math.PI / 2);
    text(c, 'PWR', -5, -2.3, 0.9); text(c, 'D2', -5, 2.3, 0.9);
  });
}
