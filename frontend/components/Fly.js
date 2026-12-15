"use client";
import { useEffect, useRef } from "react";
import { useGameStore } from "../store/useGameStore";
import CardFace, { CardBack } from "./CardFace";

function Fly({ f }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el || !el.animate) return;
    const dx = (f.spread || 0) * 26;
    const a = el.animate(
      [
        { transform: `translate(${f.from.x}px, ${f.from.y}px) scale(1.15) rotate(${-8 + (f.spread || 0) * 6}deg)`, opacity: 0.2 },
        { transform: `translate(${f.from.x}px, ${f.from.y}px) scale(1.15) rotate(${-8 + (f.spread || 0) * 6}deg)`, opacity: 1, offset: 0.12 },
        { transform: `translate(${f.to.x + dx}px, ${f.to.y}px) scale(0.8) rotate(${6 + (f.spread || 0) * 5}deg)`, opacity: 1 },
      ],
      { duration: f.ms, delay: f.delay || 0, easing: "cubic-bezier(.25,.8,.25,1)", fill: "both" },
    );
    return () => a.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-[60]" style={{ width: 68, height: 96, marginLeft: -34, marginTop: -48, opacity: 0 }}>
      {f.back || !f.type ? <CardBack size="sm" /> : <CardFace type={f.type} size="sm" />}
    </div>
  );
}

export default function FlyLayer() {
  const flies = useGameStore((s) => s.flies);
  return <>{flies.map((f) => <Fly key={f.id} f={f} />)}</>;
}
