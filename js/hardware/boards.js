export const isEsp32 = (board) => board == "esp32";

// Returns a warning for pins the board must not use, or "" if all are fine.
export function pinWarning(board, pins) {
  if (isEsp32(board) && pins.some((q) => q >= 6 && q <= 11)) {
    return "On ESP32, do not use pins 6 to 11. Change those pin numbers.";
  }
  return "";
}
