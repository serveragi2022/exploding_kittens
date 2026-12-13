"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import CardFace from "./CardFace";
import { gameAction } from "../lib/socket";

/**
 * The player's hand. Order comes from the server (it matters: thieves pick by position),
 * cards can be dragged to a new spot, and the row squeezes cards together so it always fits without scrolling.
 */
export default function Hand({ hand, sel, onToggle, onPreview, size = "md", fan = false }) {
  const [order, setOrder] = useState(() => hand.map((c) => c.id));
  const byId = new Map(hand.map((c) => [c.id, c]));
  // keep local order in sync with server (new cards appended, lost cards removed)
  useEffect(() => {
    setOrder(hand.map((c) => c.id));
  }, [hand.map((c) => c.id).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const rowRef = useRef(null);
  const [overlap, setOverlap] = useState(8);
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const fit = () => {
      const first = el.querySelector(".card");
      const n = order.length;
      if (!first || n < 2) return setOverlap(8);
      const w = first.offsetWidth;
      const gap = (el.clientWidth - 16 - n * w) / (n - 1);
      setOverlap(Math.max(-w * 0.8, Math.min(8, gap)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [order.length, size]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const dragged = useRef(false);
  const press = useRef({ t: null, long: false });
  const holdStart = (type) => { press.current.long = false; clearTimeout(press.current.t); press.current.t = setTimeout(() => { press.current.long = true; onPreview(type); }, 450); };
  const holdEnd = () => clearTimeout(press.current.t);

  function commit(next) {
    setOrder(next);
    gameAction("arrange_hand", { cardIds: next });
  }
  function onDragEnd({ active, over }) {
    setTimeout(() => { dragged.current = false; }, 0);
    if (!over || active.id === over.id) return;
    commit(arrayMove(order, order.indexOf(active.id), order.indexOf(over.id)));
  }
  const ids = order.filter((id) => byId.has(id));

  return (
    <div ref={rowRef} className={`flex justify-center px-2 ${fan ? "fan items-end" : "pb-1 pt-5"}`}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => { dragged.current = true; holdEnd(); }} onDragEnd={onDragEnd} onDragCancel={() => { dragged.current = false; }}>
        <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
          {ids.map((id, i) => (
            <SortableCard key={id} id={id} style={{ marginLeft: i ? overlap : 0 }}
              fanStyle={fan ? fanAt(i, ids.length) : undefined}
              onPointerDown={() => holdStart(byId.get(id).type)} onPointerUp={holdEnd} onPointerLeave={holdEnd}>
              <CardFace type={byId.get(id).type} size={size} selected={sel.includes(id)}
                onClick={() => { if (dragged.current) return; if (press.current.long) { press.current.long = false; return; } onToggle(byId.get(id)); }} />
            </SortableCard>
          ))}
        </SortableContext>
      </DndContext>
    </div>
  );
}

/** Shuffle your own hand so nobody remembers where your Defuse is. */
export function mixHand(hand) {
  const ids = hand.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  gameAction("arrange_hand", { cardIds: ids });
}

function SortableCard({ id, style, fanStyle, children, onPointerDown, onPointerUp, onPointerLeave }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners}
      onPointerDown={(e) => { listeners?.onPointerDown?.(e); onPointerDown(); }}
      onPointerUp={onPointerUp} onPointerLeave={onPointerLeave} onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto shrink-0 select-none touch-none"
      style={{ ...style, transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 30 : undefined, opacity: isDragging ? 0.9 : 1 }}>
      <div className="fan-slot" style={fanStyle}>{children}</div>
    </div>
  );
}

function fanAt(i, n) {
  if (n < 2) return undefined;
  const t = i / (n - 1) - 0.5; // -0.5 … 0.5
  const spread = Math.min(26, 4 * n);
  return { transform: `rotate(${t * spread}deg) translateY(${Math.abs(t) * Math.abs(t) * 60}px)` };
}
