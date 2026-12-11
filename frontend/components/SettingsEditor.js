"use client";
import { CardIcon } from "./Icons";
import { useMemo } from "react";
import { Badge, Field, Toggle } from "./ui";
import { EXPANSION_ORDER } from "../lib/config";

const NON_POOL = new Set(["exploding_kitten", "defuse", "godcat", "devilcat", "imploding_kitten"]);
const MODES = [
  ["auto", "Automatic deck", "Balanced composition for your player count"],
  ["recipe", "Recipe deck", "Attack / Defense / Future / Custom recipes (needs Recipes for Disaster)"],
  ["random_mix", "Random expansion mix", "Expansions are rolled at game start"],
  ["random", "Random custom deck", "Random card quantities from enabled editions"],
  ["custom", "Custom deck", "You choose every card count"],
];

export default function SettingsEditor({ settings, onChange, readOnly, registry, locked }) {
  const disabled = readOnly || locked;
  const eds = registry?.editions || {};
  const baseOf = (editions) => {
    const out = {};
    const ids = ["original", ...EXPANSION_ORDER.filter((id) => editions[id])];
    for (const id of ids) for (const [t, n] of Object.entries(eds[id]?.cards || {})) if (!NON_POOL.has(t)) out[t] = (out[t] || 0) + n;
    return out;
  };
  const baseCounts = useMemo(() => baseOf(settings.editions), [settings.editions, eds]); // eslint-disable-line react-hooks/exhaustive-deps
  const isCustom = (st) => st.deckMode === "custom" || (st.deckMode === "recipe" && st.recipe === "custom");

  // keeps the custom card map in sync with the enabled editions (disabled-expansion cards are dropped)
  const finalize = (next) => {
    if (!isCustom(next)) return next;
    const base = baseOf(next.editions);
    const map = {};
    for (const t of Object.keys(base)) map[t] = next.customCards?.[t] !== undefined ? next.customCards[t] : base[t];
    return { ...next, customCards: map };
  };
  const set = (patch) => onChange(finalize({ ...settings, ...patch }));
  const setEdition = (id, v) => set({ editions: { ...settings.editions, [id]: v } });
  const usingCustom = isCustom(settings);
  const cc = (t) => (settings.customCards?.[t] !== undefined ? settings.customCards[t] : baseCounts[t] || 0);
  const bump = (t, d) => set({ customCards: { ...settings.customCards, [t]: Math.max(0, Math.min(40, cc(t) + d)) } });

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center justify-between"><h4 className="font-black text-sun">Editions & expansions</h4>{locked && <Badge color="bg-bubble text-white">locked</Badge>}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Toggle checked disabled label="Original Edition" badge={<Badge color="bg-ember text-black">Required</Badge>} sub={eds.original?.desc} />
          {EXPANSION_ORDER.map((id) => {
            const e = eds[id];
            if (!e) return null;
            return (
              <Toggle key={id} checked={!!settings.editions[id]} disabled={disabled} onChange={(v) => setEdition(id, v)}
                label={e.name}
                badge={<>{e.official ? <Badge color="bg-sky/80 text-black">Official</Badge> : <Badge color="bg-bubble/80">House</Badge>}{e.adult && <Badge color="bg-red-500">18+</Badge>}</>}
                sub={e.desc} />
            );
          })}
        </div>
        {settings.editions.nsfw && (
          <label className="mt-2 flex items-center gap-2 rounded-xl bg-red-500/15 p-2 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5 accent-red-500" disabled={disabled} checked={!!settings.adultConfirmed} onChange={(e) => set({ adultConfirmed: e.target.checked })} />
            I confirm that everyone in this room is an adult (18+).
          </label>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Deck mode">
          <select className="input" disabled={disabled} value={settings.deckMode} onChange={(e) => set({ deckMode: e.target.value })}>
            {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <span className="mt-1 block text-xs text-white/50">{MODES.find((m) => m[0] === settings.deckMode)?.[2]}</span>
        </Field>
        <Field label="Turn timer">
          <select className="input" disabled={disabled} value={settings.turnTimer} onChange={(e) => set({ turnTimer: Number(e.target.value) })}>
            <option value={0}>Off</option><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={60}>60 seconds</option>
          </select>
        </Field>
        <Field label="Chaos level">
          <select className="input" disabled={disabled} value={settings.chaos || "normal"} onChange={(e) => set({ chaos: e.target.value })}>
            <option value="chill">Chill – a spare Defuse for every kitten</option>
            <option value="normal">Normal – a spare Defuse for every 2 kittens</option>
            <option value="spicy">Spicy – +1 kitten, very few spare Defuses</option>
          </select>
        </Field>
      </div>

      {settings.deckMode === "recipe" && (
        <Field label="Recipe">
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.values(registry?.recipes || {}).map((r) => (
              <button key={r.id} type="button" disabled={disabled} onClick={() => set({ recipe: r.id })}
                className={`rounded-2xl border-2 p-2.5 text-left ${settings.recipe === r.id ? "border-sun bg-sun/10" : "border-white/10 bg-black/20"}`}>
                <div className="font-black">{r.name}</div><div className="text-xs text-white/60">{r.desc}</div>
              </button>
            ))}
          </div>
          {!settings.editions.recipes && <p className="mt-2 rounded-xl bg-bubble/20 p-2 text-xs font-bold">Enable “Recipes for Disaster” above to use recipe decks.</p>}
        </Field>
      )}

      {usingCustom && (
        <div>
          <h4 className="mb-1 font-black text-sun">Custom recipe builder</h4>
          <p className="mb-2 text-xs text-white/60">Exploding Kittens and Defuse cards are added automatically for your player count.</p>
          <div className="grid max-h-72 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {Object.keys(baseCounts).map((t) => {
              const d = registry.cards[t];
              return (
                <div key={t} className="flex items-center justify-between rounded-xl bg-black/25 px-2 py-1.5">
                  <span className="truncate text-sm font-bold"><CardIcon type={d.id} className="mr-1 inline h-4 w-4 align-[-3px]" />{d.name}</span>
                  <span className="flex items-center gap-1.5">
                    <button type="button" disabled={disabled} className="btn btn-ghost btn-sm !min-h-8 !px-2.5" onClick={() => bump(t, -1)} aria-label={`less ${d.name}`}>−</button>
                    <span className="w-6 text-center font-black">{cc(t)}</span>
                    <button type="button" disabled={disabled} className="btn btn-ghost btn-sm !min-h-8 !px-2.5" onClick={() => bump(t, 1)} aria-label={`more ${d.name}`}>+</button>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function defaultSettings() {
  return {
    editions: { party: false, nsfw: false, imploding: false, streaking: false, barking: false, zombie: false, goodvsevil: false, recipes: false },
    adultConfirmed: false, deckMode: "auto", recipe: "classic", customCards: {}, turnTimer: 30, chaos: "normal",
  };
}

export function DeckSummary({ deck }) {
  if (!deck) return null;
  const s = deck.summary;
  return (
    <div className="rounded-2xl border-2 border-white/10 bg-black/25 p-3">
      <h4 className="mb-2 font-black text-sun">Deck summary <span className="text-xs font-semibold text-white/50">(for {s ? s.players : "?"} players)</span></h4>
      {s ? (
        <>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
            <Stat n={`${s.dangerPct ?? "?"}%`} l="Danger on 1st draw" tone={s.dangerPct >= 16 ? "text-red-400" : s.dangerPct >= 10 ? "text-sun" : "text-mint"} />
            <Stat n={s.totalCards} l="Total cards" />
            <Stat n={s.explosionCards} l="Explosion cards" tone="text-red-400" />
            <Stat n={s.defuseTotal} l={`Defuse (${s.defuseInDeck} in pile)`} tone="text-mint" />
            <Stat n={s.drawPileAtStart} l="Draw pile at start" />
          </div>
          <p className="mt-2 text-xs text-white/70">Hands: <b>{s.handSize}</b> + 1 Defuse · Chaos: <b className="capitalize">{s.chaos || "normal"}</b> · Enabled: {s.editions.map((e) => e.name).join(", ")}{s.recipe ? ` · Recipe: ${s.recipe}` : ""}</p>
        </>
      ) : <p className="text-sm text-white/60">The final deck is generated when the game starts.</p>}
      {deck.errors?.map((e, i) => <p key={i} className="mt-2 rounded-xl bg-red-500/25 p-2 text-sm font-bold">{e}</p>)}
      {deck.warnings?.map((w, i) => <p key={i} className="mt-1.5 rounded-xl bg-sun/15 p-2 text-xs font-semibold text-sun">{w}</p>)}
    </div>
  );
}
const Stat = ({ n, l, tone = "text-white" }) => (
  <div className="rounded-xl bg-white/5 p-2"><div className={`text-2xl font-black ${tone}`}>{n}</div><div className="text-[10px] font-bold uppercase tracking-wider text-white/50">{l}</div></div>
);
