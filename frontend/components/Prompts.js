"use client";
import { Avatar } from "./Icons";
import { useState } from "react";
import { Modal } from "./ui";
import CardFace, { CardBack } from "./CardFace";
import { gameAction } from "../lib/socket";
import { useCountdown } from "../hooks/useCountdown";

function Timer({ at }) {
  const left = useCountdown(at);
  if (left == null) return null;
  return <span className={`rounded-full px-2 py-0.5 text-xs font-black ${left < 6 ? "bg-red-500" : "bg-white/15"}`}>{left}s</span>;
}

const TITLES = {
  draw: ["EXPLODING KITTEN!", "You drew a kitten. Quick – what now?"],
  stolen: ["You were handed a kitten!", "Defuse it or explode."],
  dropped: ["Your held kitten went off!", "Your Streaking Kitten left your hand."],
  devilcat: ["DEVILCAT!", "Defuse (or a Zombie Kitten) is your only hope."],
  barking: ["BARKING KITTENS!", "Defuse or explode. You do not get to hide anything."],
};

function Explosion({ pr }) {
  const [confirm, setConfirm] = useState(false);
  const [t1, t2] = TITLES[pr.source] || TITLES.draw;
  const o = pr.options || {};
  const left = useCountdown(pr.expiresAt);
  if (!o.defuse && !o.zombie && !o.hold) return (
    <div className="pointer-events-none fixed inset-x-0 top-[24%] z-[75] flex justify-center px-4">
      <div className="anim-shake rounded-2xl border-4 border-[#2a1a0e] bg-red-600 px-5 py-3 text-center font-black text-white shadow-2xl">
        <div className="text-xl">{t1}</div><div className="text-sm opacity-90">No Defuse. You are out…</div>
      </div>
    </div>
  );
  return (
    <Modal title={t1} z={75}>
      {left != null && <div className="mb-3 h-3 overflow-hidden rounded-full bg-black/50"><div className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${left < 6 ? "bg-red-500" : "bg-orange-400"}`} style={{ width: `${Math.min(100, (left / 15) * 100)}%` }} /></div>}
      <div className="flex justify-center"><CardFace type={pr.card.type} size="md" className="anim-shake" /></div>
      <p className="mt-3 text-center text-sm font-semibold text-white/80">{t2}</p>
      <div className="mt-1 text-center"><Timer at={pr.expiresAt} /></div>
      <div className="mt-4 grid gap-2">
        <button className="btn btn-mint text-lg" disabled={!o.defuse} onClick={() => gameAction("use_defuse", { mode: "defuse" })}>Play Defuse {o.defuse ? "" : "(none)"}</button>
        {o.zombie && <button className="btn btn-yellow" onClick={() => gameAction("use_defuse", { mode: "zombie" })}>Play Zombie Kitten</button>}
        {o.hold && <button className="btn btn-yellow" onClick={() => gameAction("use_defuse", { mode: "hold" })}>Hold it with Streaking Kitten</button>}
        <button className="btn btn-danger" onClick={() => setConfirm(true)}>Explode</button>
      </div>
      {confirm && (
        <Modal title="Really explode?" z={90} onClose={() => setConfirm(false)}>
          <p className="text-sm text-white/80">You will be eliminated{o.defuse ? " even though you have a Defuse" : ""}.</p>
          <div className="mt-3 grid grid-cols-2 gap-2"><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Go back</button><button className="btn btn-danger" onClick={() => gameAction("use_defuse", { mode: "accept" })}>Yes, explode</button></div>
        </Modal>
      )}
    </Modal>
  );
}

function Insert({ pr }) {
  const max = pr.deckSize;
  const [pos, setPos] = useState(Math.min(2, max));
  const label = pos === 0 ? "on TOP (next draw!)" : pos >= max ? "at the very BOTTOM" : `${pos} card${pos === 1 ? "" : "s"} from the top`;
  const pct = max ? (pos / max) * 100 : 0;
  return (
    <Modal title={pr.context === "imploding" ? "Hide the Imploding Kitten (face-up!)" : pr.context === "bury" ? "Bury this card" : "Hide the kitten"} z={75}>
      <div className="flex justify-center"><CardFace type={pr.card.type} size="sm" faceUp={pr.card.faceUp} /></div>
      <p className="mt-3 text-center text-sm font-semibold text-white/80">Nobody else can see where you put it. Draw pile: {max} cards.{pr.remaining > 1 ? ` (${pr.remaining} cards to place)` : ""}</p>
      <div className="relative mt-4 h-8 rounded-full bg-black/40">
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sun/40 to-ember/60" style={{ width: `${pct}%` }} />
        <div className="absolute top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ember text-center text-xl leading-9 shadow-lg" style={{ left: `${pct}%` }}></div>
      </div>
      <input type="range" min={0} max={max} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="mt-3 h-10 w-full accent-orange-400" aria-label="Position in the draw pile" />
      <p className="text-center text-lg font-black text-sun">{label}</p>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        <button className="btn btn-ghost btn-sm" onClick={() => setPos(0)}>Top</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setPos(Math.floor(max / 2))}>Middle</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setPos(max)}>Bottom</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setPos(Math.floor(Math.random() * (max + 1)))}></button>
      </div>
      <div className="mt-3 text-center"><Timer at={pr.expiresAt} /></div>
      <button className="btn btn-primary mt-3 w-full text-lg" onClick={() => gameAction("insert_explosion", { position: pos })}>Hide it here</button>
    </Modal>
  );
}

function Reorder({ pr }) {
  const [order, setOrder] = useState(pr.cards.map((c) => c.id));
  const byId = Object.fromEntries(pr.cards.map((c) => [c.id, c]));
  const move = (i, d) => { const o = [...order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setOrder(o); };
  return (
    <Modal title={pr.share ? "Share the Future" : "Alter the Future"} z={75}>
      <p className="mb-2 text-sm text-white/75">Leftmost card is drawn FIRST. {pr.share ? "The next player will see the new order." : ""}</p>
      <div className="flex justify-center gap-2 overflow-x-auto pb-2">
        {order.map((id, i) => (
          <div key={id} className="flex flex-col items-center gap-1">
            <span className="text-xs font-black text-sun">{i === 0 ? "NEXT" : `#${i + 1}`}</span>
            <CardFace type={byId[id].type} size="sm" faceUp={byId[id].faceUp} />
            <div className="flex gap-1"><button className="btn btn-ghost btn-sm !px-2.5" onClick={() => move(i, -1)} aria-label="move left">◀</button><button className="btn btn-ghost btn-sm !px-2.5" onClick={() => move(i, 1)} aria-label="move right">▶</button></div>
          </div>
        ))}
      </div>
      <div className="my-2 text-center"><Timer at={pr.expiresAt} /></div>
      <button className="btn btn-primary w-full" onClick={() => gameAction("choose_card", { cardIds: order })}>Lock in this order</button>
    </Modal>
  );
}

function Pick({ pr, hand }) {
  const [sel, setSel] = useState(null);
  const cands = hand.filter((c) => pr.candidates.includes(c.id));
  return (
    <Modal title={pr.text || "Choose a card"} z={75}>
      <p className="mb-2 text-sm text-white/75">{pr.purpose === "favor" ? "They asked nicely. You choose what to give." : "Pick one of your cards."}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {cands.map((c) => <CardFace key={c.id} type={c.type} size="sm" selected={sel === c.id} onClick={() => setSel(c.id)} />)}
      </div>
      <div className="my-2 text-center"><Timer at={pr.expiresAt} /></div>
      <button className="btn btn-primary w-full" disabled={!sel} onClick={() => gameAction("choose_card", { cardIds: [sel] })}>Give this card</button>
    </Modal>
  );
}

function BlindPick({ pr, game }) {
  const [sel, setSel] = useState(null);
  const target = game.players.find((p) => p.id === pr.targetId);
  const n = pr.count;
  return (
    <Modal title={`Steal from ${target?.name || "them"}`} z={75}>
      <p className="mb-2 text-sm text-white/75">Their cards are face down, in the order they arranged them. Pick one.</p>
      <div className="flex flex-wrap justify-center gap-1.5 py-2">
        {Array.from({ length: n }, (_, i) => (
          <button key={i} type="button" onClick={() => setSel(i)} aria-label={`Card ${i + 1}`}
            className={`rounded-xl transition ${sel === i ? "-translate-y-3 ring-4 ring-sun" : "hover:-translate-y-1"}`}>
            <CardBack size="sm" label={`${i + 1}`} />
          </button>
        ))}
      </div>
      <div className="my-2 text-center"><Timer at={pr.expiresAt} /></div>
      <button className="btn btn-primary w-full" disabled={sel === null} onClick={() => gameAction("choose_card", { position: sel })}>Take this card</button>
    </Modal>
  );
}

function Heck({ pr }) {
  return (
    <Modal title="Raising Heck" z={75}>
      <div className="flex justify-center"><CardFace type={pr.card.type} size="md" faceUp={pr.card.faceUp} /></div>
      <p className="mt-2 text-center text-sm text-white/75">This is the bottom card. Keep it (your turn ends), or put it on top of the pile (your turn ends too).</p>
      <div className="mt-3 grid grid-cols-2 gap-2"><button className="btn btn-mint" onClick={() => gameAction("choose_card", { choice: "keep" })}>Keep it</button><button className="btn btn-pink" onClick={() => gameAction("choose_card", { choice: "top" })}>Put on top</button></div>
    </Modal>
  );
}

function Armageddon({ pr, game }) {
  const actor = game.players.find((p) => p.id === pr.actorId);
  return (
    <Modal title="Armageddon!" z={75}>
      <p className="text-sm text-white/80"><b>{actor?.name}</b> secretly dealt <b>Godcat</b> and <b>Devilcat</b>: one face-down in front of them, one in front of YOU. You can’t peek. Keep what you have, or swap with {actor?.name}?</p>
      <p className="mt-1 text-xs text-white/60">Devilcat explodes (Defuse required). Godcat is yours to keep.</p>
      <div className="mt-2 text-center"><Timer at={pr.expiresAt} /></div>
      <div className="mt-3 grid grid-cols-2 gap-2"><button className="btn btn-mint" onClick={() => gameAction("choose_card", { choice: "keep" })}>Keep mine</button><button className="btn btn-pink" onClick={() => gameAction("choose_card", { choice: "swap" })}>Swap!</button></div>
    </Modal>
  );
}

function Revive({ pr, game }) {
  return (
    <Modal title="Bring someone back" z={75}>
      <p className="mb-2 text-sm text-white/75">Choose carefully – they can only win by outliving you.</p>
      <div className="grid gap-2">
        {pr.options.map((id) => { const p = game.players.find((x) => x.id === id); return <button key={id} className="btn btn-ghost" onClick={() => gameAction("choose_target", { targetId: id })}><Avatar id={p.avatar} className="mr-1 h-4 w-4 align-[-2px]" />{p.name}</button>; })}
      </div>
    </Modal>
  );
}

function DiscardPick({ pr }) {
  const [sel, setSel] = useState(null);
  return (
    <Modal title="Take any card from the discard pile" wide z={75}>
      <div className="flex max-h-72 flex-wrap justify-center gap-2 overflow-y-auto">
        {pr.candidates.map((c) => <CardFace key={c.id} type={c.type} size="sm" selected={sel === c.id} onClick={() => setSel(c.id)} />)}
      </div>
      <button className="btn btn-primary mt-3 w-full" disabled={!sel} onClick={() => gameAction("choose_card", { cardIds: [sel] })}>Take it</button>
    </Modal>
  );
}

export default function PromptModal({ game }) {
  const pr = game.prompt;
  if (!pr || !pr.yours) return null;
  const hand = game.you?.hand || [];
  switch (pr.type) {
    case "explosion": return <Explosion key={pr.id} pr={pr} />;
    case "insert": return <Insert key={pr.id} pr={pr} />;
    case "reorder": return <Reorder key={pr.id} pr={pr} />;
    case "pick": return <Pick key={pr.id} pr={pr} hand={hand} />;
    case "raising_heck": return <Heck key={pr.id} pr={pr} />;
    case "armageddon_choice": return <Armageddon key={pr.id} pr={pr} game={game} />;
    case "revive": return <Revive key={pr.id} pr={pr} game={game} />;
    case "discard_pick": return <DiscardPick key={pr.id} pr={pr} />;
    case "blind_pick": return <BlindPick key={pr.id} pr={pr} game={game} />;
    default: return null;
  }
}

