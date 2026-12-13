"use client";
import { Modal } from "./ui";
import { CARD_ART } from "../lib/cardArt";

const GROUPS = [["action", "Action cards"], ["defuse", "Defuse"], ["cat", "Cat cards (play 2 or 3 of a kind to steal)"], ["kitten", "Kittens"], ["special", "Special"]];

/** Quick reference of every card in this game and what it does. */
export default function CardGuide({ types, registry, onClose }) {
  const list = (types?.length ? types : Object.keys(registry.cards)).map((t) => ({ id: t, ...registry.cards[t] })).filter((c) => c.name);
  const known = new Set(GROUPS.map(([k]) => k));
  const groups = GROUPS.map(([k, label]) => [label, list.filter((c) => (known.has(c.kind) ? c.kind === k : k === "special"))]).filter(([, l]) => l.length);
  return (
    <Modal title="All cards in this game" wide onClose={onClose} z={70}>
      <div className="space-y-4">
        {groups.map(([label, cards]) => (
          <section key={label}>
            <h3 className="mb-1 text-sm font-black uppercase tracking-wide text-sun">{label}</h3>
            <ul className="grid gap-2 sm:grid-cols-2">
              {cards.map((c) => (
                <li key={c.id} className="flex items-center gap-2 rounded-xl bg-black/30 p-1.5">
                  {CARD_ART[c.id] ? <img src={CARD_ART[c.id].src} alt="" className="h-[52px] w-[65px] shrink-0 rounded-lg object-cover" /> : <span className="h-[52px] w-[65px] shrink-0 rounded-lg bg-white/10" />}
                  <div className="min-w-0"><div className="text-sm font-black leading-tight">{c.name}</div><div className="text-xs leading-snug text-white/75">{c.desc}</div></div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <button className="btn btn-primary mt-4 w-full" onClick={onClose}>Close</button>
    </Modal>
  );
}
