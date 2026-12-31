export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

const car = '<rect x="62" y="24" width="76" height="6" rx="3" fill="#1b4f8a"/><rect x="60" y="43" width="80" height="6" rx="3" fill="#1b4f8a"/><rect x="70" y="30" width="4" height="13" fill="#c9a24e"/><rect x="126" y="30" width="4" height="13" fill="#c9a24e"/><rect x="88" y="17" width="24" height="7" rx="1" fill="#00878f"/><circle cx="76" cy="53" r="13" fill="#17181a"/><circle cx="124" cy="53" r="13" fill="#17181a"/><circle cx="76" cy="53" r="7" fill="#bfc5cc"/><circle cx="124" cy="53" r="7" fill="#bfc5cc"/>';
const light = '<rect x="95" y="65" width="10" height="35" fill="#475569"/><rect x="80" y="5" width="40" height="68" rx="8" fill="#26324d"/><circle cx="100" cy="18" r="8" fill="#ef4444"/><circle cx="100" cy="39" r="8" fill="#ffc41f"/><circle cx="100" cy="60" r="8" fill="#22c55e"/>';
const svg = (s) => `<svg viewBox="0 0 200 105" aria-hidden="true">${s}</svg>`;

export const ART = {
  car: svg(car),
  light: svg(light),
  arm: svg('<rect x="55" y="78" width="90" height="12" rx="5" fill="#1699ad"/><path d="M85 78V48L125 25L145 48" fill="none" stroke="#f2761f" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><circle cx="85" cy="48" r="8" fill="#26324d"/><path d="M140 58L150 68M155 43L165 53" stroke="#d9447a" stroke-width="8" stroke-linecap="round"/>'),
  blank: svg('<polygon points="50,25 150,25 185,85 15,85" fill="#e8eefb" stroke="#8da4c8" stroke-width="2"/><path d="M75 25L57 85M100 25V85M125 25L143 85M38 45H162M27 65H173" stroke="#c4d2e8"/>'),
  straight: svg('<path d="M30 52H170" stroke="#26324d" stroke-width="12" stroke-linecap="round"/>'),
  curve: svg('<path d="M45 85H95Q145 85 145 35V15" fill="none" stroke="#26324d" stroke-width="12" stroke-linecap="round"/>'),
  oval: svg('<rect x="25" y="18" width="150" height="70" rx="35" fill="none" stroke="#26324d" stroke-width="10"/>'),
};

// The breadboard on the home page: a resistor and an LED, with power from the left and a wire back to the blue rail.
const holes = [67, 75, 96, 104, 112, 120, 128, 146, 154, 162, 170, 178].map((y) => `M42 ${y}H259`).join("");
export const HOME_BOARD = `<svg viewBox="0 0 300 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><radialGradient id="home-glow"><stop offset="0" stop-color="#ff5a3c" stop-opacity=".75"/><stop offset="1" stop-color="#ff5a3c" stop-opacity="0"/></radialGradient></defs>
  <g transform="translate(0 9) rotate(-6 150 100)" fill="none" stroke-linecap="round">
    <rect x="30" y="52" width="240" height="160" rx="9" fill="#d9a92e" opacity=".55"/>
    <rect x="30" y="47" width="240" height="160" rx="9" fill="#fff"/>
    <path d="M40 58H260" stroke="#e0352b" stroke-width="2"/><path d="M40 84H260" stroke="#0a73e8" stroke-width="2"/>
    <path d="M30 137H270" stroke="#e3e9f4" stroke-width="7" stroke-linecap="butt"/>
    <path d="${holes}" stroke="#8f9fbd" stroke-width="3.2" stroke-dasharray="0 8"/>
    <path d="M98 120C92 158 40 118 -30 142" stroke="#c47f00" stroke-width="6"/>
    <path d="M178 112C186 150 232 128 218 75" stroke="#0a73e8" stroke-width="6"/>
    <path d="M98 112H162M162 104V46M178 104V46" stroke="#7d8796" stroke-width="2.6"/>
    <rect x="113" y="105" width="34" height="14" rx="6" fill="#e3c592"/>
    <path d="M121 105V119M129 105V119M137 105V119" stroke="#8a4513" stroke-width="3" stroke-linecap="butt"/>
    <circle class="start-glow" cx="170" cy="32" r="52" fill="url(#home-glow)"/>
    <path d="M157 46V29a13 13 0 0 1 26 0V46Z" fill="#f0322a"/><rect x="154" y="44" width="32" height="6" rx="2" fill="#c81f19"/>
    <path d="M163 38V29a7 7 0 0 1 5-6.5" stroke="#ffb3a8" stroke-width="3"/>
  </g></svg>`;

export const CHOICES = [
  { id: "traffic-light", name: "Traffic Light", base: "traffic-light-pole", art: "light" },
  { id: "line-follower", name: "Robot Car", base: "robot-car", art: "car" },
  { id: "robot-arm", name: "Robot Arm", base: "arm-base", art: "arm" },
];

export const EMPTY_PROGRAM = () => ({ blocks: { blocks: [{ type: "start", x: 30, y: 30 }] } });
