"use client";
import { useGameStore } from "../store/useGameStore";
import { CardIcon } from "./Icons";
import { CARD_ART } from "../lib/cardArt";
import { PawPrint } from "lucide-react";

const SIZES = {
  xs: "w-10 h-14 text-[8px]",
  sm: "w-[68px] h-24 text-[9px]",
  md: "w-[92px] h-[132px] text-[10px]",
  lg: "w-[128px] h-[184px] text-xs",
};
const ICON = { xs: "h-5 w-5", sm: "h-8 w-8", md: "h-11 w-11", lg: "h-16 w-16" };
const CORNER = { xs: "hidden", sm: "h-2.5 w-2.5", md: "h-3 w-3", lg: "h-3.5 w-3.5" };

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
        <div className="card-band"><span className="truncate px-1 font-black leading-tight">{d.name}</span></div>
        <div className="card-art">{art ? <img src={art.src} alt="" draggable={false} /> : <CardIcon type={type} className={ICON[size]} />}</div>
        {size === "lg" && art && <span className="card-flavor">{art.flavor}</span>}
        {size === "lg" && <span className="card-desc">{d.desc}</span>}
        <div className="card-foot"><span className="card-kind">{KIND[d.kind] || "CARD"}</span>{art && size !== "xs" && size !== "sm" && <span className="card-exp">{art.expansion}</span>}</div>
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
