"use client";
import { Avatar } from "./Icons";
import { Eye, Shuffle, Maximize, Skull, WifiOff, Crown, Dog, Magnet, VolumeX, Volume2, RotateCw, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useGameStore } from "../store/useGameStore";
import CardFace, { CardBack, cardDef } from "./CardFace";
import PromptModal from "./Prompts";
import { DrawnCard, FxLayer, GameLog, NoticeModal, Toasts } from "./Overlays";
import { Modal } from "./ui";
import Hand, { mixHand } from "./Hand";
import { gameAction, leaveRoom, request } from "../lib/socket";
import { setMuted, isMuted, sfx } from "../lib/sound";
import { useCountdown, useProgress } from "../hooks/useCountdown";

// ----------------------------------------------------------------------------- play planning
function sameTitle(types, registry) {
  const nonFeral = types.filter((t) => t !== "feral_cat");
  if (nonFeral.length === types.length) return types.every((t) => t === types[0]);
  return nonFeral.every((t) => registry.cards[t]?.kind === "cat" && t === nonFeral[0]);
}

function planPlay(sel, hand, registry, game, myTurn) {
  const cards = sel.map((id) => hand.find((c) => c.id === id)).filter(Boolean);
  if (!cards.length) return { valid: false, hint: "Tap a card to select it · tap again to play" };
  const types = cards.map((c) => c.type);
  const defs = types.map((t) => cardDef(registry, t));
  if (cards.length === 1) {
    const d = defs[0];
    const t = types[0];
    if (t === "godcat") return myTurn ? { valid: true, label: "Play Godcat as…", needs: { god: true } } : { valid: false, hint: "Godcat can only be played on your turn" };
    if (t === "clairvoyance") return game.prompt?.type === "insert" && !game.prompt.yours ? { valid: true, label: "Watch the kitten", needs: {} } : { valid: false, hint: "Play Clairvoyance while someone is hiding a kitten" };
    if (t === "nope") return game.window ? { valid: true, label: "NOPE!", nope: true, needs: {} } : { valid: false, hint: "Nope cancels an action – wait for someone to play one" };
    if (d.play === "combo") return { valid: false, hint: `${d.name} needs a partner: select 2 or 3 matching cats` };
    if (d.play === "never") return { valid: false, hint: `${d.name} can't be played directly` };
    if (d.play === "turn" && !myTurn) return { valid: false, hint: "Wait for your turn" };
    return { valid: true, label: `Play ${d.name}`, needs: { target: d.target } };
  }
  if (!myTurn) return { valid: false, hint: "Combos can only be played on your turn" };
  if (cards.length === 2 || cards.length === 3) {
    if (!sameTitle(types, registry)) return { valid: false, hint: "Combo cards must have the same title" };
    if (defs.some((d) => d.comboOk === false)) return { valid: false, hint: "One of those cards can't be used in a combo" };
    return { valid: true, label: cards.length === 2 ? "Play pair · steal random" : "Play triple · name a card", needs: { target: "player", named: cards.length === 3 } };
  }
  if (cards.length === 5) {
    if (new Set(types).size !== 5) return { valid: false, hint: "Five-card combo needs 5 DIFFERENT cards" };
    return { valid: true, label: "Play 5 different · take from discard", needs: {} };
  }
  return { valid: false, hint: "Combos use 2, 3 or 5 cards" };
}

// ----------------------------------------------------------------------------- seats
function useMedia(q) {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}

async function goLandscape() {
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); } catch {}
  try { await screen.orientation.lock("landscape"); } catch {}
}

function Seat({ p, game, targetable, onPick, compact, tiny, style }) {
  const isTurn = game.status === "active" && game.turn?.playerId === p.id;
  const chip = p.status === "eliminated" ? ["Eliminated", "bg-red-600"] : p.status === "disconnected" ? ["Disconnected", "bg-zinc-500"] : ["Playing", "bg-emerald-600"];
  if (tiny) return (
    <button type="button" disabled={!targetable} onClick={() => targetable && onPick(p.id)}
      className={`flex shrink-0 items-center gap-1 rounded-full border-2 bg-plum/90 py-0.5 pl-0.5 pr-2 text-[11px] font-black ${isTurn ? "border-sun" : targetable ? "anim-turn border-bubble" : "border-white/10"} ${!p.alive ? "opacity-50" : ""}`}>
      <span className="relative grid h-6 w-6 place-items-center rounded-full bg-black/30"><Avatar id={p.avatar} className="h-4 w-4" />{!p.alive && <Skull className="absolute -right-1 -top-1 h-3.5 w-3.5 text-red-300" />}</span>
      <span className="max-w-20 truncate">{p.name}</span>
      <span className="rounded bg-black/40 px-1">{p.handCount}</span>
      {p.crown > 0 && <Crown className="h-3 w-3" />}
    </button>
  );
  return (
    <button type="button" disabled={!targetable} onClick={() => targetable && onPick(p.id)} style={style}
      className={`${compact ? "relative w-[88px] shrink-0" : "absolute w-[96px] -translate-x-1/2 -translate-y-1/2"} rounded-2xl border-2 bg-plum/90 p-1.5 text-center shadow-lg transition ${isTurn ? "border-sun anim-turn" : "border-white/10"} ${targetable ? "cursor-pointer ring-4 ring-bubble hover:scale-105" : "cursor-default"} ${!p.alive ? "opacity-60 grayscale" : ""}`}>
      <div className="relative mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/30 text-3xl">
        <Avatar id={p.avatar} className="h-7 w-7" />
        {!p.alive && <Skull className="absolute -right-1 -top-1 h-5 w-5 text-red-300" />}
        {p.status === "disconnected" && p.alive && <WifiOff className="absolute -right-1 -top-1 h-4 w-4 text-white/70" />}
      </div>
      <div className="mt-0.5 truncate text-[11px] font-black">{p.name}</div>
      <div className="flex items-center justify-center gap-1 text-[10px] font-black">
        <span className="rounded bg-black/40 px-1">{p.handCount}</span>
        {p.crown > 0 && <span title="Tower of Power crown" className="inline-flex items-center gap-0.5"><Crown className="h-3.5 w-3.5" />{p.crown}</span>}
        {p.barking && <span title="Barking Kitten face-up"><Dog className="h-3.5 w-3.5" /></span>}
        {p.takenBy && <span title="I'll Take That"><Magnet className="h-3.5 w-3.5" /></span>}
      </div>
      <span className={`mt-0.5 inline-block rounded-full px-1.5 py-px text-[9px] font-black uppercase ${chip[1]}`}>{chip[0]}</span>
      {isTurn && game.turn.remaining > 1 && <span className="absolute -right-1 -top-2 rounded-full bg-bubble px-1.5 text-[10px] font-black">×{game.turn.remaining}</span>}
    </button>
  );
}

function ringPositions(count) {
  return Array.from({ length: count }).map((_, i) => {
    const theta = (Math.PI / 2) + ((i + 1) * 2 * Math.PI) / (count + 1);
    return { left: `${50 + 44 * Math.cos(theta)}%`, top: `${50 + 41 * Math.sin(theta)}%` };
  });
}

// ----------------------------------------------------------------------------- main
export default function GameTable() {
  const router = useRouter();
  const game = useGameStore((s) => s.game);
  const room = useGameStore((s) => s.room);
  const registry = useGameStore((s) => s.registry);
  const session = useGameStore((s) => s.session);
  const connected = useGameStore((s) => s.connected);
  const [sel, setSel] = useState([]);
  const [picker, setPicker] = useState(null);
  const [showLog, setShowLog] = useState(false);
  const [preview, setPreview] = useState(null);
  const short = useMedia("(orientation: landscape) and (max-height: 540px)");
  const portraitPhone = useMedia("(orientation: portrait) and (max-width: 640px)");
  const shuffling = useGameStore((s) => s.fx.some((f) => f.type === "shuffle"));
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [peekSeen, setPeekSeen] = useState(0);

  const myId = session.playerId;
  const hand = game.you?.hand || [];
  const me = game.players.find((p) => p.id === myId);
  const myTurn = game.status === "active" && game.turn?.playerId === myId && me?.alive;
  const busy = !!game.window || !!game.prompt;
  const sorted = useMemo(() => [...hand].sort((a, b) => (cardDef(registry, a.type).kind + a.type).localeCompare(cardDef(registry, b.type).kind + b.type)), [hand, registry]);
  useEffect(() => { setSel((s) => s.filter((id) => hand.some((c) => c.id === id))); }, [hand]);

  const myIdx = game.order.indexOf(myId);
  const opponents = game.order.map((_, k) => game.order[(myIdx + 1 + k) % game.order.length]).filter((id) => id !== myId).map((id) => game.players.find((p) => p.id === id));
  const pos = ringPositions(opponents.length);

  const plan = planPlay(sel, hand, registry, game, myTurn);
  const turnTotal = game.rules.turnMs;
  const turnLeft = useCountdown(game.status === "active" ? game.turn?.deadline : null);
  const turnProg = useProgress(game.turn?.deadline, turnTotal);
  const currentName = game.players.find((p) => p.id === game.turn?.playerId)?.name;

  function toggle(c) {
    sfx.click();
    if (sel.includes(c.id) && sel.length === 1 && plan.valid) { play(); return; }
    setSel((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]));
  }

  function send(extra = {}) {
    if (plan.nope) { gameAction("nope_action", { cardId: sel[0] }); setSel([]); setPicker(null); return; }
    gameAction("play_card", { cardIds: sel, ...extra });
    setSel([]); setPicker(null);
  }
  function play() {
    if (!plan.valid) return;
    const n = plan.needs || {};
    const base = {};
    const chain = (ex) => {
      if (n.target && ex.targetId === undefined) return setPicker({ mode: "target", kind: n.target, ex });
      if (n.named && ex.named === undefined) return setPicker({ mode: "named", ex });
      send(ex);
    };
    if (n.god) return setPicker({ mode: "god", ex: base });
    chain(base);
  }
  const needsTarget = picker?.mode === "target";

  const drawable = myTurn && !busy && !game.turn?.pending;

  return (
    <div className={`relative mx-auto flex max-w-6xl flex-col px-2 sm:px-4 ${short ? "h-dvh overflow-hidden py-1" : "min-h-dvh pb-2 pt-2"}`}>
      <Toasts /><FxLayer /><NoticeModal /><DrawnCard />
      {/* top bar */}
      <header className={`flex items-center justify-between gap-2 rounded-2xl bg-black/30 px-3 ${short ? "py-0.5" : "py-2"}`}>
        <div className="min-w-0 text-sm font-black"><span className="truncate">{room?.name}</span> <span className="rounded bg-white/10 px-1.5 text-xs text-sun">{room?.code}</span></div>
        <div className="flex items-center gap-1.5">
          {!connected && <span className="rounded-full bg-red-600 px-2 py-1 text-xs font-black">Reconnecting…</span>}
          <button className="btn btn-ghost btn-sm" aria-label="Full screen, landscape" onClick={goLandscape}><Maximize className="h-4 w-4" /></button>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowLog((v) => !v)}>Log</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setMuted(!muted); setMutedState(!muted); }} aria-label="toggle sound">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setLeaveAsk(true)}>Leave</button>
        </div>
      </header>

      {portraitPhone && <button className="mt-1 rounded-xl bg-sky/20 px-3 py-1 text-xs font-bold" onClick={goLandscape}>Turn your phone sideways (or tap here) to see the whole table at once.</button>}
      {/* mobile opponent strip */}
      <div className={`no-scrollbar flex gap-1.5 overflow-x-auto ${short ? "mt-1 justify-center" : "mt-2 pb-1 md:hidden"}`}>
        {opponents.map((p) => <Seat key={p.id} p={p} game={game} compact tiny={short} targetable={needsTarget && ((picker.kind === "dead") === !p.alive)} onPick={(id) => { const ex = { ...picker.ex, targetId: id }; setPicker(null); const n = plan.needs; if (n.named && ex.named === undefined) setPicker({ mode: "named", ex }); else send(ex); }} />)}
      </div>

      {/* table */}
      <section className={`relative mx-auto w-full flex-1 ${short ? "mt-0 min-h-0" : "mt-2 md:min-h-[430px] md:max-h-[560px]"}`} style={{ minHeight: short ? 0 : 230 }}>
        <div className={`table-felt absolute mx-auto rounded-[50%] ${short ? "inset-x-[12%] inset-y-0" : "inset-x-0 inset-y-2 md:inset-x-[9%] md:inset-y-[9%]"}`} />
        {/* desktop ring */}
        <div className={`absolute inset-0 hidden ${short ? "" : "md:block"}`}>
          {opponents.map((p, i) => (
            <Seat key={p.id} p={p} game={game} style={pos[i]} targetable={needsTarget && ((picker.kind === "dead") === !p.alive)}
              onPick={(id) => { const ex = { ...picker.ex, targetId: id }; setPicker(null); if (plan.needs.named && ex.named === undefined) setPicker({ mode: "named", ex }); else send(ex); }} />
          ))}
        </div>
        {/* center */}
        <div className={`absolute inset-0 flex flex-col items-center justify-center px-6 ${short ? "gap-1" : "gap-2"}`}>
          <div className="text-center">
            <div className={`rounded-full px-4 py-1 text-sm font-black ${myTurn ? "bg-sun text-black anim-turn" : "bg-black/40"}`}>
              {game.status === "ended" ? "Game over" : myTurn ? `YOUR TURN${game.turn.remaining > 1 ? ` · ${game.turn.remaining} turns` : ""}` : `${currentName}'s turn${game.turn?.remaining > 1 ? ` ×${game.turn.remaining}` : ""}`}
              {turnLeft != null && game.status === "active" && <span className="ml-2">{turnLeft}s</span>}
            </div>
            {turnTotal > 0 && game.status === "active" && <div className="mx-auto mt-1 h-1.5 w-40 overflow-hidden rounded-full bg-black/40"><div className="h-full bg-sun transition-all" style={{ width: `${turnProg * 100}%` }} /></div>}
          </div>
          <div className="flex items-center gap-4 sm:gap-8">
            <button type="button" disabled={!drawable} onClick={() => gameAction("draw_card")} aria-label="Draw a card" className={`relative rounded-2xl ${drawable ? "anim-turn cursor-pointer hover:scale-105" : "cursor-default"} transition`}>
              <CardBack size={short ? "sm" : "md"} label={`${game.deckCount}`} />
              {shuffling && <><CardBack size={short ? "sm" : "md"} className="anim-riffle-l pointer-events-none !absolute inset-0" /><CardBack size={short ? "sm" : "md"} className="anim-riffle-r pointer-events-none !absolute inset-0" /></>}
              {drawable && <span className="absolute inset-x-0 -bottom-3 mx-auto w-max rounded-full bg-sun px-2 text-xs font-black text-black">DRAW</span>}
            </button>
            <div className="text-center text-2xl" title="Direction of play">{game.direction === 1 ? <RotateCw className="mx-auto h-6 w-6" /> : <RotateCcw className="mx-auto h-6 w-6" />}</div>
            <div className="relative">
              {game.discardTop.length ? <CardFace type={game.discardTop[game.discardTop.length - 1]} size={short ? "sm" : "md"} onClick={() => setPreview(game.discardTop[game.discardTop.length - 1])} /> : <div className={`flex items-center ${short ? "h-24 w-[68px]" : "h-[172px] w-[112px]"} justify-center rounded-2xl border-2 border-dashed border-white/20 text-xs text-white/40`}>discard</div>}
              <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2 text-[10px] font-black">{game.discardCount}</span>
            </div>
          </div>
          {game.topFaceUp && <div className="anim-pop rounded-full bg-violet-700 px-3 py-1 text-xs font-black">Top card is the face-up Imploding Kitten!</div>}
          <div className="flex flex-wrap justify-center gap-1.5 text-[11px] font-black text-white/70">
            {game.playmat.godcat !== undefined && (game.playmat.godcat || game.playmat.devilcat) && <span className="rounded-full bg-black/40 px-2">Playmat: {game.playmat.godcat ? "" : "—"} {game.playmat.devilcat ? "" : "—"}</span>}
            {game.stashCount > 0 && <span className="rounded-full bg-black/40 px-2">Crown stash: {game.stashCount}</span>}
            {game.barkingFront && <span className="rounded-full bg-black/40 px-2">Barking Kitten waiting for its twin</span>}
            {game.players.some((p) => !p.alive) && <span className="rounded-full bg-black/40 px-2">{game.players.filter((p) => !p.alive).length} out · {game.players.filter((p) => p.alive).length} alive</span>}
          </div>
        </div>
      </section>

      {/* banners: nope window / waiting on someone */}
      <div className={short ? "pointer-events-auto absolute left-1/2 top-10 z-30 w-[min(560px,70vw)] -translate-x-1/2" : ""}>
      <NopeBar game={game} hand={hand} myId={myId} registry={registry} />
      {game.prompt && !game.prompt.yours && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-sky/15 px-3 py-2 text-sm font-bold">
          <span>{game.prompt.label}</span>
        </div>
      )}
      {game.you?.peek && game.you.peek.at !== peekSeen && (
        <div className="anim-pop mt-2 rounded-2xl bg-violet-900/80 p-2">
          <div className="mb-1 flex items-center justify-between text-xs font-black text-sun"><span>You see the top {game.you.peek.cards.length} cards (next first)</span><button className="btn btn-ghost btn-sm !min-h-7 !py-0" onClick={() => setPeekSeen(game.you.peek.at)}>hide</button></div>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">{game.you.peek.cards.map((c, i) => <CardFace key={i} type={c.type} size="xs" faceUp={c.faceUp} />)}</div>
        </div>
      )}

      </div>
      {/* log ticker */}
      <div className={`mt-2 max-h-14 overflow-hidden rounded-xl bg-black/30 px-3 py-1.5 text-xs ${short ? "hidden" : ""}`}><GameLog lines={game.log} limit={2} /></div>

      {/* hand area */}
      <section className={`rounded-3xl bg-black/35 ${short ? "mt-1 px-2 py-1" : "mt-2 p-2 sm:p-3"}`}>
        <div className={`flex flex-wrap items-center justify-between gap-2 ${short ? "" : "mb-1"}`}>
          <div className="flex items-center gap-2 text-sm font-black">
            <Avatar id={me?.avatar} className="h-6 w-6" /><span>{me?.name}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${!me?.alive ? "bg-red-600" : "bg-emerald-600"}`}>{!me?.alive ? "Eliminated" : "Playing"}</span>
            <span className="text-xs text-white/60">{hand.length} cards</span>
            {me?.crown > 0 && <span title="Crown stash">{me.crown}</span>}
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs font-bold text-white/60 sm:inline">{plan.valid ? "" : plan.hint}</span>
            {hand.length > 1 && <button className="btn btn-ghost btn-sm" title="Mix up your hand" aria-label="Mix up your hand" onClick={() => mixHand(hand)}><Shuffle className="h-4 w-4" /></button>}
            {sel.length > 0 && <button className="btn btn-ghost btn-sm" aria-label="View selected card" onClick={() => { const c = hand.find((x) => x.id === sel[sel.length - 1]); if (c) setPreview(c.type); }}><Eye className="h-4 w-4" /> View</button>}
            {sel.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setSel([])}>Clear</button>}
            <button className={`btn btn-sm ${plan.nope ? "btn-danger" : "btn-primary"} !px-5 text-base`} disabled={!plan.valid} onClick={play}>{plan.valid ? plan.label : "Play"}</button>
          </div>
        </div>
        {!plan.valid && !short && <p className="mb-1 text-xs font-bold text-white/60 sm:hidden">{plan.hint}</p>}
        {!short && <p className="mb-0.5 text-center text-[11px] font-semibold text-white/50">Hold a card to read it · drag to move it · thieves pick by position!</p>}
        {hand.length === 0
          ? <p className="py-6 text-center text-sm font-bold text-white/50">{me?.alive ? "Your hand is empty. Draw a card!" : "You are out – watch the chaos unfold."}</p>
          : <Hand hand={hand} sel={sel} onToggle={toggle} onPreview={setPreview} size={short ? "ms" : "md"} />}
      </section>

      {preview && (
        <Modal title={cardDef(registry, preview).name} onClose={() => setPreview(null)}>
          <div className="flex justify-center"><CardFace type={preview} size="xl" /></div>
          <button className="btn btn-primary mt-4 w-full" onClick={() => setPreview(null)}>Close</button>
        </Modal>
      )}
      {showLog && (
        <Modal title="Game log" onClose={() => setShowLog(false)}><GameLog lines={game.log} limit={40} /></Modal>
      )}
      {picker?.mode === "target" && (
        <Modal title={picker.kind === "dead" ? "Choose an eliminated player" : "Choose a target"} onClose={() => setPicker(null)}>
          <p className="mb-2 text-sm text-white/70">Tap a highlighted player at the table, or pick here:</p>
          <div className="grid gap-2">
            {game.players.filter((p) => p.id !== myId && (picker.kind === "dead" ? !p.alive : p.alive)).map((p) => (
              <button key={p.id} className="btn btn-ghost justify-between" onClick={() => { const ex = { ...picker.ex, targetId: p.id }; setPicker(null); if (plan.needs.named && ex.named === undefined) setPicker({ mode: "named", ex }); else send(ex); }}>
                <span className="inline-flex items-center gap-1"><Avatar id={p.avatar} className="h-4 w-4" /> {p.name}</span><span className="text-xs">{p.handCount}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {picker?.mode === "named" && (
        <Modal title="Name the card you want" wide onClose={() => setPicker(null)}>
          <div className="flex max-h-72 flex-wrap justify-center gap-2 overflow-y-auto">
            {game.cardTypes.filter((t) => t !== "exploding_kitten").map((t) => <CardFace key={t} type={t} size="xs" onClick={() => send({ ...picker.ex, named: t })} />)}
          </div>
        </Modal>
      )}
      {picker?.mode === "god" && (
        <Modal title="Play Godcat as…" wide onClose={() => setPicker(null)}>
          <div className="flex max-h-72 flex-wrap justify-center gap-2 overflow-y-auto">
            {Object.values(registry.cards).filter((d) => d.godOk && game.cardTypes.includes(d.id)).map((d) => (
              <CardFace key={d.id} type={d.id} size="xs" onClick={() => {
                const ex = { asCard: d.id };
                if (d.target) { setPicker({ mode: "target", kind: d.target, ex }); plan.needs = { ...plan.needs, target: d.target }; } else send(ex);
              }} />
            ))}
          </div>
        </Modal>
      )}
      {leaveAsk && (
        <Modal title="Leave the game?" onClose={() => setLeaveAsk(false)}>
          <p className="text-sm text-white/80">If you leave now you forfeit and are eliminated.</p>
          <div className="mt-3 grid grid-cols-2 gap-2"><button className="btn btn-ghost" onClick={() => setLeaveAsk(false)}>Stay</button><button className="btn btn-danger" onClick={async () => { await leaveRoom(); router.push("/"); }}>Leave</button></div>
        </Modal>
      )}
      <PromptModal game={game} />
      {game.status === "ended" && <GameOver game={game} room={room} myId={myId} onLeave={async () => { await leaveRoom(); router.push("/"); }} />}
    </div>
  );
}

function NopeBar({ game, hand, myId, registry }) {
  const w = game.window;
  const left = useCountdown(w?.expiresAt);
  const prog = useProgress(w?.expiresAt, game.rules.windowMs);
  if (!w) return null;
  const actor = game.players.find((p) => p.id === w.actorId);
  const me = game.players.find((p) => p.id === myId);
  const hasNope = hand.some((c) => c.type === "nope") && (me?.alive || game.rules.zombie);
  const noped = w.nopes % 2 === 1;
  return (
    <div className={`anim-pop mt-2 rounded-2xl border-2 p-3 ${noped ? "border-red-400 bg-red-900/50" : "border-sun/60 bg-black/50"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-black">
          <Avatar id={actor?.avatar} className="mr-1 h-4 w-4 align-[-2px]" /><b>{actor?.name}</b> plays <span className="text-sun">{w.label}</span>
          {w.cards?.length > 1 && <span className="text-white/60"> ({w.cards.map((t) => cardDef(registry, t).name).join(", ")})</span>}
          <div className="text-xs text-white/70">{w.nopes === 0 ? "Anyone can Nope it…" : noped ? `NOPED (${w.nopes}×) – it will be cancelled` : `YUP (${w.nopes}× Noped back) – it will happen`}</div>
        </div>
        <button className="btn btn-danger" disabled={!hasNope} onClick={() => gameAction("nope_action")}>NOPE{left != null ? ` (${left})` : ""}</button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-red-400 transition-all" style={{ width: `${prog * 100}%` }} /></div>
    </div>
  );
}

function GameOver({ game, room, myId, onLeave }) {
  const s = game.summary;
  const winner = game.players.find((p) => p.id === game.winnerId);
  const isHost = room?.hostId === myId;
  const mins = s ? Math.round(s.durationMs / 1000) : 0;
  return (
    <Modal title={winner ? `${winner.name} wins!` : "Game over"} z={85}>
      <div className="flex justify-center"><Avatar id={winner?.avatar} className="h-16 w-16 text-sun" /></div>
      {winner?.id === myId && <p className="mt-1 text-center font-black text-mint">That’s you! Purrfect.</p>}
      {s && (
        <div className="mt-3 space-y-1 text-sm font-semibold text-white/80">
          <p>{Math.floor(mins / 60)}m {mins % 60}s · {Object.values(s.cardsPlayed).reduce((a, b) => a + b, 0)} cards played</p>
          <p><b>Elimination order:</b> {s.eliminationOrder.map((e) => `${e.order}. ${e.name}`).join(" → ") || "—"}</p>
        </div>
      )}
      <div className="mt-4 grid gap-2">
        {isHost ? <button className="btn btn-primary" onClick={() => request("return_to_lobby").catch(() => {})}>Back to lobby (play again)</button> : <p className="text-center text-xs text-white/60">Waiting for the host to start another round…</p>}
        <a className="btn btn-ghost" href="/history">Game history</a>
        <button className="btn btn-ghost" onClick={onLeave}>Leave room</button>
      </div>
    </Modal>
  );
}
