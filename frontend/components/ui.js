"use client";
import { Avatar } from "./Icons";
import { useEffect } from "react";

export function Modal({ title, children, onClose, wide = false, z = 60 }) {
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape" && onClose) onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center" style={{ zIndex: z }} onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`panel anim-pop max-h-[92dvh] w-full overflow-y-auto p-5 ${wide ? "max-w-3xl" : "max-w-md"}`} role="dialog" aria-modal="true">
        {title && <h3 className="mb-3 text-xl font-black text-sun">{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, disabled, label, sub, badge }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange && onChange(!checked)} aria-pressed={checked}
      className={`flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition ${checked ? "border-mint/70 bg-mint/10" : "border-white/10 bg-black/20"} ${disabled ? "opacity-70" : "hover:border-sun/60"}`}>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-extrabold">{label}{badge}</span>
        {sub && <span className="mt-0.5 block text-xs font-semibold leading-snug text-white/60">{sub}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? "bg-mint" : "bg-white/20"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}

export function Badge({ children, color = "bg-white/15 text-white" }) {
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${color}`}>{children}</span>;
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-extrabold uppercase tracking-wider text-white/70">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-white/50">{hint}</span>}
    </label>
  );
}

export function AvatarPicker({ value, onChange, avatars }) {
  return (
    <div className="grid grid-cols-8 gap-1.5">
      {avatars.map((a) => (
        <button key={a} type="button" onClick={() => onChange(a)} aria-label={`Avatar ${a}`} title={a}
          className={`aspect-square rounded-xl text-2xl transition ${value === a ? "scale-110 bg-sun/90 shadow-lg ring-2 ring-white" : "bg-white/10 hover:bg-white/20"} grid place-items-center`}><Avatar id={a} className="h-6 w-6" /></button>
      ))}
    </div>
  );
}
