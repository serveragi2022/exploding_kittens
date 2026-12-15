"use client";
import { CardIcon } from "./Icons";
import { Bomb, LifeBuoy } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useGameStore } from "../store/useGameStore";
import CardFace from "./CardFace";
import { Modal } from "./ui";

export function Toasts() {
  const toasts = useGameStore((s) => s.toasts);
  const tone = { info: "bg-plum-2 border-white/20", good: "bg-emerald-700 border-mint/60", bad: "bg-red-800 border-red-400/60", error: "bg-red-700 border-red-300/70" };
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[95] flex flex-col items-center gap-2 px-3" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`anim-pop max-w-md rounded-2xl border-2 px-4 py-2 text-sm font-extrabold shadow-xl ${tone[t.kind] || tone.info}`}>{t.text}</div>
      ))}
    </div>
  );
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 70 }).map((_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 1.8, dur: 2.5 + Math.random() * 2.5,
    color: ["#ffd23f", "#ff4f9a", "#ff8a1f", "#3ee6a8", "#4cc9ff"][i % 5],
  })), []);
  return bits.map((b, i) => <span key={i} className="confetti" style={{ left: `${b.left}%`, background: b.color, animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }} />);
}

export function FxLayer() {
  const fx = useGameStore((s) => s.fx);
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden>
      {fx.map((f) => {
        if (f.type === "boom") return (
          <div key={f.id} className="absolute inset-0 flex items-center justify-center anim-shake">
            <div className="anim-flash absolute inset-0 bg-gradient-to-br from-red-600 via-orange-500 to-yellow-300" />
            <div className="boom-ring" /><div className="boom-ring r2" />
            {Array.from({ length: 16 }, (_, i) => <span key={i} className="boom-particle" style={{ "--a": `${(i * 360) / 16}deg`, "--d": `${28 + (i % 3) * 14}vmin`, animationDelay: `${(i % 4) * 30}ms` }} />)}
            <Bomb className="anim-boom h-[28vmin] w-[28vmin] text-white drop-shadow-xl" strokeWidth={1.5} />
            <div className="anim-pop absolute bottom-[22%] rounded-3xl bg-black/70 px-6 py-3 text-center text-2xl font-black text-sun sm:text-4xl">
              {f.kind === "devilcat" ? "DEVILCAT!" : f.kind === "barking_kitten" ? "BARKING KITTENS!" : f.kind === "imploding_kitten" ? "IMPLODING KITTEN!" : "EXPLODING KITTEN!"}
              <div className="text-base text-white/80">{f.who}</div>
            </div>
          </div>
        );
        if (f.type === "defuse") return (
          <div key={f.id} className="absolute inset-0 flex items-center justify-center">
            <div className="anim-flash absolute inset-0 bg-gradient-to-br from-emerald-500/60 to-sky/40" />
            <div className="anim-pop text-center"><LifeBuoy className="mx-auto h-[22vmin] w-[22vmin] text-white drop-shadow-xl" strokeWidth={1.5} /><div className="rounded-2xl bg-black/70 px-5 py-2 text-2xl font-black text-mint">{f.who} DEFUSED IT!</div></div>
          </div>
        );
        if (f.type === "eliminated") return (
          <div key={f.id} className="absolute inset-x-0 top-[28%] flex justify-center"><div className="anim-pop rounded-3xl bg-red-900/90 px-6 py-4 text-center text-3xl font-black">{f.who} exploded!</div></div>
        );
        if (f.type === "noped") return (
          <div key={f.id} className="absolute inset-0 flex items-center justify-center"><div className="anim-boom text-[16vmin] font-black text-red-400 drop-shadow-[0_6px_0_rgba(0,0,0,.6)]">NOPE!</div></div>
        );
        if (f.type === "played") return (
          <div key={f.id} className="absolute inset-x-0 top-[17%] flex justify-center px-3"><div className="anim-slideup flex max-w-full items-center gap-2 rounded-2xl border-4 border-[#2a1a0e] bg-[#fff3c4] px-4 py-2 text-base font-black text-[#2a1a0e] shadow-xl sm:text-xl"><CardIcon type={f.card} className="h-6 w-6 shrink-0" /><span className="truncate">{f.who} played {f.text}{f.to ? ` → ${f.to}` : ""}</span></div></div>
        );
        if (f.type === "win") return (
          <div key={f.id} className="absolute inset-0"><Confetti /><div className="absolute inset-x-0 top-[30%] flex justify-center"><div className="anim-pop rounded-3xl bg-black/70 px-8 py-5 text-center text-4xl font-black text-sun">{f.who} wins!</div></div></div>
        );
        return null;
      })}
    </div>
  );
}

export function NoticeModal() {
  const notice = useGameStore((s) => s.notice);
  const setNotice = useGameStore((s) => s.setNotice);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 9000); return () => clearTimeout(t); }, [notice, setNotice]);
  if (!notice) return null;
  return (
    <Modal title={notice.title} onClose={() => setNotice(null)} z={70}>
      <div className="flex flex-wrap justify-center gap-2">
        {(notice.cards || []).map((c, i) => <CardFace key={i} type={c.type} size="sm" faceUp={c.faceUp} />)}
      </div>
      <button className="btn btn-yellow mt-4 w-full" onClick={() => setNotice(null)}>Got it</button>
    </Modal>
  );
}

export function DrawnCard() {
  const drawn = useGameStore((s) => s.drawn);
  if (!drawn) return null;
  return (
    <div key={drawn.at} className="pointer-events-none fixed bottom-[34%] left-1/2 z-[70] -translate-x-1/2 anim-flip text-center">
      <CardFace type={drawn.type} size="md" />
      <div className="mt-1 rounded-full bg-black/70 px-3 py-1 text-xs font-black text-sun">{drawn.stolen ? "You stole" : "You drew"}</div>
    </div>
  );
}

export function GameLog({ lines, limit = 12 }) {
  const shown = lines.slice(-limit).reverse();
  const color = { death: "text-red-300", explosion: "text-orange-300", defuse: "text-mint", nope: "text-red-200", win: "text-sun", turn: "text-sky", attack: "text-bubble", revive: "text-lime-300" };
  return (
    <ul className="space-y-1 text-xs font-semibold">
      {shown.map((l, i) => <li key={`${l.t}-${i}`} className={`${color[l.kind] || "text-white/80"} ${i === 0 ? "font-black" : "opacity-80"}`}>{l.text}</li>)}
    </ul>
  );
}
