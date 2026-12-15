// Cards that fly across the table (hand → discard, deck → seat, victim → thief).
import { useGameStore } from "../store/useGameStore";
const st = () => useGameStore.getState();

function pt(sel) {
  if (typeof document === "undefined") return null;
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width || r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}
function seatPt(id) {
  if (id && id === st().session?.playerId) {
    const h = document.querySelector("[data-hand]");
    if (h) { const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.3 }; }
  }
  return id ? pt(`[data-seat="${id}"]`) : null;
}
const pile = (name) => pt(`[data-pile="${name}"]`);

/** A played card (or combo) flies from the player to the discard pile. */
export function flyPlayed(d) {
  const from = seatPt(d.playerId), to = pile("discard");
  if (!from || !to) return;
  (d.cards || []).slice(0, 5).forEach((type, i) => st().addFly({ from, to, type, delay: i * 80, ms: 520, spread: i - ((d.cards.length - 1) / 2) }));
}
/** A face-down card travels between two seats (steals, favors). */
export function flySeatToSeat(fromId, toId) {
  const from = seatPt(fromId), to = seatPt(toId);
  if (from && to) st().addFly({ from, to, back: true, delay: 0, ms: 620 });
}
/** A drawn card flies from the deck to a seat. */
export function flyDraw(toId) {
  const from = pile("deck"), to = seatPt(toId);
  if (from && to) st().addFly({ from, to, back: true, delay: 0, ms: 480 });
}
