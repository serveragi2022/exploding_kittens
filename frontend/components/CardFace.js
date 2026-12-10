"use client";
import { useGameStore } from "../store/useGameStore";
import { CardIcon } from "./Icons";
import { CARD_ART } from "../lib/cardArt";
import { PawPrint } from "lucide-react";

const SIZES = {
  xs: "w-10 h-14 text-[8px]",
  sm: "w-[68px] h-24 text-[9px]",
  ms: "w-[86px] h-[128px] text-[8.5px]",
  md: "w-[112px] h-[172px] text-[10px]",
  lg: "w-[150px] h-[224px] text-[11px]",
  xl: "w-[240px] h-[360px] text-[15px]",
};
const DESC = { ms: true, md: true, lg: true, xl: true };
const ICON = { ms: "h-9 w-9", xs: "h-5 w-5", sm: "h-8 w-8", md: "h-11 w-11", lg: "h-16 w-16", xl: "h-24 w-24" };
const CORNER = { ms: "hidden", xs: "hidden", sm: "hidden", md: "hidden", lg: "hidden", xl: "hidden" };

export function cardDef(registry, type) {
  return (registry && registry.cards && registry.cards[type]) || { id: type, name: type, color: "#555", desc: "", kind: "action" };
}

const KIND = { kitten: "BOOM", defuse: "SAVE", protect: "SAVE", passive: "HOLD", special: "SPECIAL", reaction: "NOW", action: "ACTION", cat: "CAT" };

export default function CardFace({ type, size = "md", selected = false, dim = false, onClick, faceUp, badge, className = "", style }) {
  const registry = useGameStore((s) => s.registry);
  const d = cardDef(registry, type);
  const art = CARD_ART[type];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} title={`${d.name}: ${d.desc}`} aria-label={d.name} aria-pressed={onClick ? selected : undefined}
      className={`card ${SIZES[size]} ${selected ? "selected" : ""} ${dim ? "dim" : ""} ${onClick ? "cursor-pointer hover:-translate-y-1" : ""} ${className}`}
      style={{ "--c": d.color, ...style }}>
      <div className="card-inner">
        <div className="card-band"><span className={`card-title ${size === "xs" ? "one" : "two"}`}>{d.name}</span></div>
        <div className="card-art">{art ? <img src={art.src} alt="" draggable={false} /> : <CardIcon type={type} className={ICON[size]} />}</div>
        {(size === "lg" || size === "xl") && art && <span className="card-flavor">{art.flavor}</span>}
        {DESC[size] && d.desc && <span className={`card-desc ${size === "md" || size === "ms" ? "clamp" : ""} ${size === "ms" ? "tiny" : ""}`}>{d.desc}</span>}
        <div className="card-foot"><span className="card-kind">{KIND[d.kind] || "CARD"}</span>{art && DESC[size] && <span className="card-exp">{art.expansion}</span>}</div>
        <CardIcon type={type} className={`card-corner left-1 top-1 ${CORNER[size]}`} />
        <CardIcon type={type} className={`card-corner bottom-1 right-1 rotate-180 ${CORNER[size]}`} />
      </div>
      {faceUp && <span className="absolute -right-2 -top-2 rounded-full bg-sun px-1.5 py-0.5 text-[9px] font-black text-black">FACE UP</span>}
      {badge}
    </Tag>
  );
}

export function CardBack({ size = "md", label, className = "" }) {
  return (
    <div className={`card card-back ${SIZES[size]} ${className}`} style={{ "--c": "#4c2a99" }}>
      <div className="card-inner">
        <span className="card-back-seal"><PawPrint className={ICON[size]} strokeWidth={2} aria-hidden /></span>
        {label && <span className="font-black">{label}</span>}
      </div>
    </div>
  );
}
