// Silk labels printed on the BuxinBlox board models.
export const BOARD_LAYOUT = {
  uno: {
    name: "Arduino Uno",
    logic: "5 V",
    left: ["NC", "IOREF", "RESET", "3.3V", "5V", "GND", "GND", "VIN"],
    right: ["SCL", "SDA", "AREF", "GND", "13", "12", "~11", "~10", "~9", "8", "7", "~6", "~5", "4", "~3", "2", "TX→1", "RX←0"],
    bottom: ["A0", "A1", "A2", "A3", "A4", "A5"],
  },
  nano: {
    name: "Arduino Nano",
    logic: "5 V",
    left: ["D12", "D11", "D10", "D9", "D8", "D7", "D6", "D5", "D4", "D3", "D2", "GND", "RST", "RX0", "TX1"],
    right: ["D13", "3V3", "REF", "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "5V", "RST", "GND", "VIN"],
    bottom: [],
  },
  nanoold: {
    name: "Nano (old bootloader)",
    logic: "5 V",
    left: ["D12", "D11", "D10", "D9", "D8", "D7", "D6", "D5", "D4", "D3", "D2", "GND", "RST", "RX0", "TX1"],
    right: ["D13", "3V3", "REF", "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "5V", "RST", "GND", "VIN"],
    bottom: [],
  },
  esp32: {
    name: "ESP32",
    logic: "3.3 V",
    left: ["VIN", "GND", "D13", "D12", "D14", "D27", "D26", "D25", "D33", "D32", "D35", "D34", "VN", "VP", "EN"],
    right: ["3V3", "GND", "D15", "D2", "D4", "RX2", "TX2", "D5", "D18", "D19", "D21", "RX0", "TX0", "D22", "D23"],
    bottom: [],
  },
};

const ESP_SILK = {
  1: "TX0", 3: "RX0", 16: "RX2", 17: "TX2", 36: "VP", 39: "VN",
};

export function boardFamily(board) {
  return board === "esp32" ? "esp32" : "avr";
}

export function boardTitle(board) {
  return BOARD_LAYOUT[board]?.name || "Board";
}

// Label as printed on the board. ESP32 also shows the GPIO number used in code.
export function silkPin(board, pin) {
  if (pin === null || pin === undefined || pin === "" || Number(pin) < 0) return "No pin";
  const n = Number(pin);
  if (board === "esp32") {
    const silk = ESP_SILK[n] || `D${n}`;
    return silk === `D${n}` || silk === `GPIO ${n}` ? silk : `${silk} (GPIO ${n})`;
  }
  if (n >= 14 && n <= 19) return `A${n - 14}`;
  if (board === "nano" || board === "nanoold") return `D${n}`;
  return String(n);
}

export function powerPin(board, kind) {
  if (kind === "gnd") return "GND";
  if (kind === "3v3") return board === "esp32" ? "3V3" : board === "nano" || board === "nanoold" ? "3V3" : "3.3V";
  if (kind === "5v") return board === "esp32" ? "VIN" : "5V";
  if (kind === "vin") return "VIN";
  return kind;
}

export function silkMatches(board, label, pin) {
  const silk = silkPin(board, pin);
  const text = String(label || "");
  return text === silk || text.includes(silk) || silk.includes(text);
}

// Finds the printed pin on the board drawing for one end of a connection.
// "slot" picks the first, second or third pin when the same name is printed twice.
export function boardPinSpot(board, end) {
  const layout = BOARD_LAYOUT[board];
  if (!layout || !end) return null;
  const all = [];
  // The right side comes first because it faces the parts.
  for (const side of ["right", "left", "bottom"]) layout[side].forEach((name, index) => all.push({ side, index, name }));
  let names;
  if (end.gpio !== null && end.gpio !== undefined) {
    const n = Number(end.gpio);
    names = board === "esp32" ? [ESP_SILK[n] || `D${n}`]
      : n >= 14 ? [`A${n - 14}`]
        : board === "uno" ? [String(n), `~${n}`, n === 0 ? "RX←0" : n === 1 ? "TX→1" : ""]
          : [n === 0 ? "RX0" : n === 1 ? "TX1" : `D${n}`];
  } else names = [end.pin];
  const found = all.filter((p) => names.includes(p.name));
  return found[Math.min(end.slot || 0, found.length - 1)] || null;
}