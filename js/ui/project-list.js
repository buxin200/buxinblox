import { $ } from "./dom.js";
import { say } from "./toast.js";

export function renderProjectList(cards, onSelect, activeId) {
  for (const card of cards) {
    const b = document.createElement("button");
    b.className = "pj";
    if (!card.comingSoon && card.id === activeId) b.classList.add("active");
    b.innerHTML = `<img src="${card.image}" alt=""><span>${String(card.title).replace(/<br\s*\/?>/gi, " ")}</span>${card.comingSoon ? `<span class="soon-label">Coming soon</span>` : ""}`;
    b.onclick = () => (card.comingSoon ? say("This project is coming soon.") : onSelect(card.id));
    $("pop").append(b);
  }
}
