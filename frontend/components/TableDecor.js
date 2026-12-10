"use client";
// Original "kitchen table" scene for the game screen. All shapes hand-coded.
const O = "#2a1a0e";

export function KitchenTable() {
  return (
    <div className="kitchen-bg pointer-events-none absolute inset-0" aria-hidden>
      <div className="tablecloth absolute left-1/2 top-[3%] h-[78%] w-[86%] -translate-x-1/2 rounded-[48px]" />
      <svg className="absolute left-[2%] top-[54%] w-[11%] min-w-16 max-w-36" viewBox="0 0 120 90"><ellipse cx="60" cy="70" rx="52" ry="14" fill="#0003" /><path d="M10 40 h100 l-12 34 q-38 10 -76 0 z" fill="#3fa1d8" stroke={O} strokeWidth="4" /><ellipse cx="60" cy="40" rx="50" ry="12" fill="#c98a4b" stroke={O} strokeWidth="4" />{[[40, 36], [58, 42], [74, 35], [50, 44], [82, 41]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#8a5426" stroke={O} strokeWidth="1.5" />)}<path d="M38 58 q8 -8 16 0 q8 -8 16 0" fill="none" stroke="#fff" strokeWidth="4" /></svg>
      <svg className="absolute right-[3%] top-[30%] w-[8%] min-w-12 max-w-24" viewBox="0 0 100 100"><circle cx="50" cy="52" r="40" fill="#e2547a" stroke={O} strokeWidth="4" /><path d="M16 40 q34 -12 68 10 M14 60 q36 -16 72 4 M28 82 q20 -40 50 -66 M44 90 q14 -44 44 -58" fill="none" stroke="#b02e57" strokeWidth="4" /><path d="M86 60 q14 20 0 36" fill="none" stroke="#e2547a" strokeWidth="5" strokeLinecap="round" /></svg>
      <svg className="absolute left-[16%] top-[4%] w-[7%] min-w-10 max-w-20" viewBox="0 0 100 80"><ellipse cx="50" cy="66" rx="44" ry="10" fill="#0003" /><path d="M18 22 h56 l-6 40 q-22 8 -44 0 z" fill="#f4efe2" stroke={O} strokeWidth="4" /><path d="M74 30 q20 0 16 16 q-4 10 -20 8" fill="none" stroke={O} strokeWidth="5" /><ellipse cx="46" cy="22" rx="28" ry="7" fill="#b5652b" stroke={O} strokeWidth="3" /><path d="M36 10 q4 -8 0 -12 M52 10 q4 -8 0 -12" stroke="#fff" strokeWidth="3" fill="none" opacity=".7" /></svg>
      <svg className="absolute bottom-[34%] right-[10%] w-[6%] min-w-10 max-w-16" viewBox="0 0 100 60"><path d="M10 30 l14 -12 v24 z" fill="#9aa7b3" stroke={O} strokeWidth="3" /><path d="M24 30 h56" stroke="#e8e2d2" strokeWidth="6" strokeLinecap="round" />{[34, 46, 58, 70].map((x) => <path key={x} d={`M${x} 18 v24`} stroke="#e8e2d2" strokeWidth="4" strokeLinecap="round" />)}<circle cx="86" cy="30" r="9" fill="#e8e2d2" stroke={O} strokeWidth="3" /></svg>
    </div>
  );
}

/** Semicircle gauge: chance that the next card is a kitten. */
export function ChanceMeter({ pct, small }) {
  const a = Math.PI * (1 - Math.min(100, Math.max(0, pct)) / 100);
  const nx = 60 + 40 * Math.cos(a), ny = 62 - 40 * Math.sin(a);
  return (
    <div className={`flex flex-col items-center ${small ? "w-16" : "w-24"}`} title="Chance the next card is a kitten">
      <svg viewBox="0 0 120 72" className="w-full drop-shadow">
        <path d="M8 64 A52 52 0 0 1 112 64 Z" fill="#fdf6e3" stroke={O} strokeWidth="4" />
        <path d="M18 62 A42 42 0 0 1 42 25" fill="none" stroke="#3fae5a" strokeWidth="10" />
        <path d="M42 25 A42 42 0 0 1 78 25" fill="none" stroke="#f5c23a" strokeWidth="10" />
        <path d="M78 25 A42 42 0 0 1 102 62" fill="none" stroke="#e5483b" strokeWidth="10" />
        <line x1="60" y1="62" x2={nx.toFixed(1)} y2={ny.toFixed(1)} stroke={O} strokeWidth="5" strokeLinecap="round" style={{ transition: "all .6s" }} />
        <circle cx="60" cy="62" r="7" fill={O} />
      </svg>
      <span className={`-mt-1 rounded-md border-2 border-[#2a1a0e] bg-white px-2 font-black text-[#2a1a0e] ${small ? "text-xs" : "text-lg"}`}>{Math.round(pct)}%</span>
    </div>
  );
}

/** Sticky note that says whose turn it is. */
export function TurnNote({ mine, name, remaining, seconds, small }) {
  return (
    <div className={`turn-note relative rotate-2 text-center font-black leading-none text-[#2a1a0e] ${small ? "w-24 p-2" : "w-36 p-3"} ${mine ? "anim-turn" : ""}`}>
      <span className="absolute -top-2 left-1/2 h-4 w-12 -translate-x-1/2 -rotate-3 bg-white/60" />
      {mine
        ? <div className={small ? "text-2xl" : "text-4xl"}>YOUR<br />TURN</div>
        : <div className={small ? "text-sm" : "text-lg"}><span className="block truncate">{name}</span><span className="text-[0.8em] opacity-70">is playing</span></div>}
      {remaining > 1 && <div className="mt-1 text-xs">× {remaining} turns</div>}
      {seconds != null && <div className="mt-1 text-xs opacity-70">{seconds}s</div>}
    </div>
  );
}
