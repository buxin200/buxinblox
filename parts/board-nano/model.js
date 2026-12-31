import { createBoardModel } from "../board-detail.js";
import { buildDetailedBoard } from "../board-shape.js";

export function createModel(T) {
  return createBoardModel(T, BOARD, "board-nano");
}

export function build(ctx, instance, host) {
  return buildDetailedBoard(ctx, instance, host, createModel);
}

function BOARD(k) {
  const { pcb, smd, chip, led, button, male, icsp, silk, traces, text, part, box, steel, hole, tan, black, red } = k;
  const T = 8.5, y = T + 1.6;
  pcb([[-21.6, -8.89], [21.6, -8.89], [21.6, 8.89], [-21.6, 8.89]], 0x12468a, T,
    [-20.3, 20.3].flatMap(x => [-7.62, 7.62].map(z => [x, z, 0.82])));
  const dig = ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RST', 'RX0', 'TX1'];
  const ana = ['D13', '3V3', 'REF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'];
  male(dig, -17.78, -7.62, T); male(ana, -17.78, 7.62, T);
  const usb = part('usb'); box(9.2, 3.9, 7.7, steel, -18, y, 0, usb); box(0.2, 2.3, 5.8, hole, -22.62, y + 0.8, 0, usb);
  chip(-1, 0, y, 5.6, 5.6, 1, 'MEGA328P', 4, 8, Math.PI / 4);
  button(9, 0, y, 4.2, red); icsp(17.8, 0, y, true, true);
  led('power', 13.2, -3.6, y, 0x35ff55); led('builtin', 13.2, -1.2, y, 0xffa31a);
  led(null, 13.2, 1.2, y, 0xff3030); led(null, 13.2, 3.6, y, 0x35ff55);
  for (const x of [-11, -8.8, -6.8, 4.8]) for (const z of [-3, 0, 3]) smd(x, z, y, true, z ? tan : black);
  silk(43.2, 17.8, y + 0.02, c => {
    traces(c, 40, 16, 'rgba(130,180,255,.3)');
    [[dig, -5.2], [ana, 5.2]].forEach(([l, z]) => l.forEach((s, i) => text(c, s, -17.78 + i * 2.54, z, 1.05, -Math.PI / 2)));
    ['PWR', 'L', 'TX', 'RX'].forEach((s, i) => text(c, s, 11, -3.6 + i * 2.4, 0.8));
    text(c, 'RST', 9, -3, 0.9); text(c, 'ARDUINO NANO', 2, -3.4, 0.9, 0);
  });
}
