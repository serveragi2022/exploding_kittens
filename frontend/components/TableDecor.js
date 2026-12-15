"use client";
// Original "kitchen table" scene for the game screen. All shapes hand-coded.
const O = "#2a1a0e";

export const THEMES = [["kitchen", "Kitchen"], ["garden", "Garden picnic"], ["parol", "Pasko (parol)"], ["space", "Outer space"]];

const Svg = ({ cls, vb, children }) => <svg className={`absolute ${cls}`} viewBox={vb} aria-hidden>{children}</svg>;

function Kitchen() {
  return (<>
    <Svg cls="left-[2%] top-[54%] w-[11%] min-w-16 max-w-36" vb="0 0 120 90"><ellipse cx="60" cy="70" rx="52" ry="14" fill="#0003" /><path d="M10 40 h100 l-12 34 q-38 10 -76 0 z" fill="#3fa1d8" stroke={O} strokeWidth="4" /><ellipse cx="60" cy="40" rx="50" ry="12" fill="#c98a4b" stroke={O} strokeWidth="4" />{[[40, 36], [58, 42], [74, 35], [50, 44], [82, 41]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#8a5426" stroke={O} strokeWidth="1.5" />)}<path d="M38 58 q8 -8 16 0 q8 -8 16 0" fill="none" stroke="#fff" strokeWidth="4" /></Svg>
    <Svg cls="right-[3%] top-[30%] w-[8%] min-w-12 max-w-24" vb="0 0 100 100"><circle cx="50" cy="52" r="40" fill="#e2547a" stroke={O} strokeWidth="4" /><path d="M16 40 q34 -12 68 10 M14 60 q36 -16 72 4 M28 82 q20 -40 50 -66 M44 90 q14 -44 44 -58" fill="none" stroke="#b02e57" strokeWidth="4" /><path d="M86 60 q14 20 0 36" fill="none" stroke="#e2547a" strokeWidth="5" strokeLinecap="round" /></Svg>
    <Svg cls="left-[16%] top-[4%] w-[7%] min-w-10 max-w-20" vb="0 0 100 80"><ellipse cx="50" cy="66" rx="44" ry="10" fill="#0003" /><path d="M18 22 h56 l-6 40 q-22 8 -44 0 z" fill="#f4efe2" stroke={O} strokeWidth="4" /><path d="M74 30 q20 0 16 16 q-4 10 -20 8" fill="none" stroke={O} strokeWidth="5" /><ellipse cx="46" cy="22" rx="28" ry="7" fill="#b5652b" stroke={O} strokeWidth="3" /></Svg>
    <Svg cls="bottom-[34%] right-[10%] w-[6%] min-w-10 max-w-16" vb="0 0 100 60"><path d="M10 30 l14 -12 v24 z" fill="#9aa7b3" stroke={O} strokeWidth="3" /><path d="M24 30 h56" stroke="#e8e2d2" strokeWidth="6" strokeLinecap="round" />{[34, 46, 58, 70].map((x) => <path key={x} d={`M${x} 18 v24`} stroke="#e8e2d2" strokeWidth="4" strokeLinecap="round" />)}<circle cx="86" cy="30" r="9" fill="#e8e2d2" stroke={O} strokeWidth="3" /></Svg>
  </>);
}

const Flower = ({ c, r = 10 }) => (<g>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="50" cy="26" rx={r * 0.8} ry={r} fill={c} stroke={O} strokeWidth="3" transform={`rotate(${a} 50 50)`} />)}<circle cx="50" cy="50" r="9" fill="#ffd23f" stroke={O} strokeWidth="3" /></g>);
function Garden() {
  return (<>
    <Svg cls="left-[3%] top-[8%] w-[9%] min-w-12 max-w-28" vb="0 0 100 100"><Flower c="#ff7aa8" /></Svg>
    <Svg cls="left-[5%] top-[58%] w-[8%] min-w-10 max-w-24" vb="0 0 100 100"><Flower c="#ffffff" r={11} /></Svg>
    <Svg cls="right-[3%] top-[22%] w-[9%] min-w-12 max-w-28" vb="0 0 100 100"><Flower c="#b18cff" /></Svg>
    <Svg cls="right-[6%] bottom-[34%] w-[8%] min-w-10 max-w-24" vb="0 0 100 100"><Flower c="#ff9a3c" r={11} /></Svg>
    <Svg cls="left-[12%] bottom-[38%] w-[6%] min-w-9 max-w-16" vb="0 0 100 100"><ellipse cx="50" cy="55" rx="34" ry="30" fill="#e5483b" stroke={O} strokeWidth="4" /><path d="M50 25 v60" stroke={O} strokeWidth="4" /><circle cx="38" cy="45" r="5" fill={O} /><circle cx="62" cy="50" r="5" fill={O} /><circle cx="50" cy="26" r="11" fill={O} /></Svg>
  </>);
}

const Parol = ({ cls, a = "#ff3b3b", b = "#ffd23f" }) => (
  <Svg cls={cls} vb="0 0 120 150"><path d="M60 0 v22" stroke="#e8d9a0" strokeWidth="3" />
    <g transform="translate(60 78)">{Array.from({ length: 10 }, (_, i) => <path key={i} d="M0 -10 L9 -48 L0 -34 L-9 -48 Z" fill={i % 2 ? b : a} stroke={O} strokeWidth="2.5" transform={`rotate(${i * 36})`} />)}<circle r="17" fill="#fff6c8" stroke={O} strokeWidth="3" /><circle r="8" fill={a} /></g>
    <path d="M52 128 l8 22 l8 -22" fill="none" stroke="#ffd23f" strokeWidth="4" strokeLinecap="round" /></Svg>
);
function ParolScene() {
  return (<>
    <Parol cls="left-[1%] top-[-2%] w-[12%] min-w-14 max-w-32 anim-float" a="#e5483b" b="#ffd23f" />
    <Parol cls="right-[2%] top-[-3%] w-[10%] min-w-12 max-w-28 anim-float" a="#2fae5b" b="#ff7aa8" />
    <Parol cls="left-[4%] bottom-[30%] w-[8%] min-w-10 max-w-20" a="#3fa1d8" b="#fff6c8" />
    <svg className="absolute inset-x-0 top-0 h-10 w-full" viewBox="0 0 400 30" preserveAspectRatio="none" aria-hidden><path d="M0 4 Q50 24 100 6 T200 6 T300 6 T400 4" fill="none" stroke="#5a3d1e" strokeWidth="1.5" />{Array.from({ length: 16 }, (_, i) => <circle key={i} cx={12 + i * 25} cy={i % 2 ? 17 : 12} r="3.5" fill={["#ff4d4d", "#ffd23f", "#3ddc84", "#4db8ff"][i % 4]} className="anim-spark" style={{ animationDelay: `${i * 130}ms` }} />)}</svg>
  </>);
}

function Space() {
  return (<>
    {Array.from({ length: 28 }, (_, i) => <span key={i} className="anim-spark absolute rounded-full bg-white" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, width: 2 + (i % 3), height: 2 + (i % 3), animationDelay: `${(i % 7) * 200}ms` }} />)}
    <Svg cls="left-[3%] top-[10%] w-[10%] min-w-12 max-w-28" vb="0 0 100 100"><circle cx="50" cy="50" r="34" fill="#ff9a3c" stroke={O} strokeWidth="4" /><path d="M16 56 q34 14 68 -8" fill="none" stroke="#ffd23f" strokeWidth="6" /><ellipse cx="50" cy="52" rx="48" ry="9" fill="none" stroke="#ffe9a8" strokeWidth="4" transform="rotate(-18 50 52)" /></Svg>
    <Svg cls="right-[3%] top-[36%] w-[8%] min-w-10 max-w-24" vb="0 0 100 100"><circle cx="50" cy="50" r="32" fill="#5ac8fa" stroke={O} strokeWidth="4" /><circle cx="38" cy="40" r="7" fill="#2f95d0" /><circle cx="62" cy="62" r="9" fill="#2f95d0" /></Svg>
    <Svg cls="left-[6%] bottom-[34%] w-[8%] min-w-10 max-w-24 anim-float" vb="0 0 100 120"><path d="M50 4 C72 24 72 70 66 92 H34 C28 70 28 24 50 4 Z" fill="#f4f4f4" stroke={O} strokeWidth="4" /><circle cx="50" cy="44" r="10" fill="#7fd3ff" stroke={O} strokeWidth="4" /><path d="M34 80 l-16 22 l22 -6 z M66 80 l16 22 l-22 -6 z" fill="#e5483b" stroke={O} strokeWidth="3" /><path d="M42 94 q8 24 16 0" fill="#ffd23f" stroke="#ff7a1a" strokeWidth="3" /></Svg>
  </>);
}

export function KitchenTable({ theme = "kitchen" }) {
  const t = THEMES.some(([k]) => k === theme) ? theme : "kitchen";
  return (
    <div className={`scene scene-${t} pointer-events-none absolute inset-0 overflow-hidden`} aria-hidden>
      <div className="tablecloth absolute left-1/2 top-[3%] h-[78%] w-[86%] -translate-x-1/2 rounded-[48px]" />
      {t === "kitchen" && <Kitchen />}{t === "garden" && <Garden />}{t === "parol" && <ParolScene />}{t === "space" && <Space />}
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
