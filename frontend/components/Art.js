"use client";
import { Bomb, PawPrint, Sparkles, Flame, Fish, Zap, Star } from "lucide-react";
const Bit = ({ Icon, style }) => <Icon className="anim-float absolute text-white/70" strokeWidth={1.5} style={style} />;
// Original artwork (hand-built SVG). No third-party or commercial illustrations.

export function BombCat({ className = "", mood = "happy" }) {
  return (
    <svg viewBox="0 0 320 320" className={className} role="img" aria-label="Cartoon cat clutching a bomb">
      <defs>
        <radialGradient id="bc-fur" cx="40%" cy="35%" r="75%"><stop offset="0" stopColor="#ffb85c" /><stop offset="1" stopColor="#f2760d" /></radialGradient>
        <radialGradient id="bc-bomb" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#5b4a8a" /><stop offset="1" stopColor="#160c33" /></radialGradient>
      </defs>
      {/* tail */}
      <g className="anim-wag"><path d="M232 250 C 300 250, 308 170, 270 150" fill="none" stroke="#f2760d" strokeWidth="22" strokeLinecap="round" /><path d="M262 158 l12 -14" stroke="#7a2e00" strokeWidth="10" strokeLinecap="round" /></g>
      {/* body */}
      <ellipse cx="160" cy="250" rx="86" ry="62" fill="url(#bc-fur)" stroke="#7a2e00" strokeWidth="5" />
      {/* ears */}
      <path d="M78 110 L92 40 L142 82 Z" fill="url(#bc-fur)" stroke="#7a2e00" strokeWidth="5" strokeLinejoin="round" />
      <path d="M242 110 L228 40 L178 82 Z" fill="url(#bc-fur)" stroke="#7a2e00" strokeWidth="5" strokeLinejoin="round" />
      <path d="M96 92 L100 62 L122 82 Z" fill="#ff7ab8" /><path d="M224 92 L220 62 L198 82 Z" fill="#ff7ab8" />
      {/* head */}
      <ellipse cx="160" cy="135" rx="94" ry="80" fill="url(#bc-fur)" stroke="#7a2e00" strokeWidth="5" />
      {/* stripes */}
      <path d="M160 58 v28 M136 64 l6 24 M184 64 l-6 24" stroke="#c4550a" strokeWidth="9" strokeLinecap="round" />
      {/* eyes */}
      <g className="anim-blink"><ellipse cx="122" cy="132" rx="19" ry={mood === "scared" ? 26 : 22} fill="#fff" stroke="#3b1a00" strokeWidth="4" /><circle cx="128" cy="134" r="10" fill="#1a0a33" /><circle cx="132" cy="129" r="4" fill="#fff" /></g>
      <g className="anim-blink"><ellipse cx="198" cy="132" rx="19" ry={mood === "scared" ? 26 : 22} fill="#fff" stroke="#3b1a00" strokeWidth="4" /><circle cx="192" cy="134" r="10" fill="#1a0a33" /><circle cx="196" cy="129" r="4" fill="#fff" /></g>
      {/* nose, mouth, whiskers */}
      <path d="M150 158 h20 l-10 12 z" fill="#ff4f9a" stroke="#7a2e00" strokeWidth="3" strokeLinejoin="round" />
      <path d="M160 170 v8 M160 178 q-14 14 -28 4 M160 178 q14 14 28 4" fill="none" stroke="#3b1a00" strokeWidth="4" strokeLinecap="round" />
      <path d="M96 164 l-40 -8 M96 176 l-42 6 M224 164 l40 -8 M224 176 l42 6" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      <ellipse cx="100" cy="168" rx="12" ry="7" fill="#ff7ab8" opacity=".6" /><ellipse cx="220" cy="168" rx="12" ry="7" fill="#ff7ab8" opacity=".6" />
      {/* bomb */}
      <g>
        <circle cx="160" cy="252" r="46" fill="url(#bc-bomb)" stroke="#0b0420" strokeWidth="5" />
        <ellipse cx="144" cy="234" rx="12" ry="7" fill="#fff" opacity=".35" />
        <rect x="150" y="196" width="20" height="14" rx="4" fill="#3a2a66" stroke="#0b0420" strokeWidth="3" />
        <path d="M160 196 q-4 -22 18 -26" fill="none" stroke="#e8c27a" strokeWidth="5" strokeLinecap="round" />
        <g className="anim-spark"><path d="M178 170 l4 -12 l4 12 l12 4 l-12 4 l-4 12 l-4 -12 l-12 -4 z" fill="#ffd23f" stroke="#ff8a1f" strokeWidth="2" /></g>
      </g>
      {/* paws */}
      <ellipse cx="116" cy="236" rx="20" ry="14" fill="url(#bc-fur)" stroke="#7a2e00" strokeWidth="4" />
      <ellipse cx="204" cy="236" rx="20" ry="14" fill="url(#bc-fur)" stroke="#7a2e00" strokeWidth="4" />
    </svg>
  );
}

export function Logo({ className = "" }) {
  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0 drop-shadow-[0_4px_0_rgba(0,0,0,.4)]" aria-hidden>
        <circle cx="30" cy="38" r="22" fill="#1a0f3d" stroke="#ffd23f" strokeWidth="4" />
        <path d="M14 26 L16 8 L28 18 Z M46 26 L44 8 L32 18 Z" fill="#ff8a1f" stroke="#7a2e00" strokeWidth="2.5" strokeLinejoin="round" />
        <ellipse cx="30" cy="38" rx="17" ry="15" fill="#ff8a1f" stroke="#7a2e00" strokeWidth="2.5" />
        <circle cx="24" cy="36" r="4" fill="#fff" /><circle cx="36" cy="36" r="4" fill="#fff" /><circle cx="25" cy="37" r="2" fill="#1a0a33" /><circle cx="35" cy="37" r="2" fill="#1a0a33" />
        <path d="M28 42 h4 l-2 3 z" fill="#ff4f9a" />
        <path d="M44 14 q8 -6 12 2" fill="none" stroke="#e8c27a" strokeWidth="3" strokeLinecap="round" />
        <g className="anim-spark"><path d="M57 8 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 z" fill="#ffd23f" /></g>
      </svg>
      <div className="leading-none">
        <div className="text-2xl font-black tracking-tight text-sun drop-shadow-[0_3px_0_rgba(0,0,0,.45)] sm:text-3xl">EXPLODING <span className="text-bubble">KITTENS</span></div>
        <div className="mt-1 text-xs font-extrabold uppercase tracking-[.3em] text-ember sm:text-sm">Party Edition</div>
      </div>
    </div>
  );
}

export function FloatingBits() {
  const bits = [Bomb, PawPrint, Sparkles, Flame, Fish, Zap, Star];
  return (
    <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden opacity-40" aria-hidden>
      {Array.from({ length: 14 }).map((_, i) => (
        <Bit key={i} Icon={bits[i % bits.length]} style={{ left: `${(i * 73) % 100}%`, top: `${(i * 41) % 100}%`, animationDelay: `${i * 0.37}s`, animationDuration: `${4 + (i % 5)}s`, width: `${18 + (i % 4) * 8}px`, height: `${18 + (i % 4) * 8}px` }} />
      ))}
    </div>
  );
}
