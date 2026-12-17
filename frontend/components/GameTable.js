"use client";
import { Avatar } from "./Icons";
import { Palette, Eye as EyeIcon, ArrowDownAZ, CircleHelp, UserX, Pause, Play, ShieldCheck, ShieldOff, Music, Eye, Shuffle, Maximize, Skull, WifiOff, Crown, Dog, Magnet, VolumeX, Volume2, RotateCw, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useGameStore } from "../store/useGameStore";
import CardFace, { CardBack, cardDef } from "./CardFace";
import PromptModal from "./Prompts";
import { DrawnCard, FxLayer, GameLog, NoticeModal, Toasts } from "./Overlays";
import { Modal } from "./ui";
import Hand, { mixHand } from "./Hand";
import CardGuide from "./CardGuide";
import { KitchenTable, ChanceMeter, TurnNote, THEMES } from "./TableDecor";
import FlyLayer from "./Fly";
import RoomTools from "./RoomTools";
import { CARD_ART } from "../lib/cardArt";
import { gameAction, leaveRoom, request } from "../lib/socket";
import { setMuted, isMuted, sfx, music, setMusicOn, isMusicOn } from "../lib/sound";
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
function PauseClock({ at }) {
  const left = useCountdown(at);
  return left == null ? null : <p className="text-xs opacity-60">Resumes by itself in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</p>;
}

function arcPositions(n) {
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const span = Math.min(72, 20 * n);
    const x = 50 + (t - 0.5) * span;
    const y = 6 + 14 * Math.pow(Math.abs(t - 0.5) * 2, 2);
    return { left: `${x}%`, top: `${y}%` };
  });
}

const EMOTES = ["Nice!", "Nooo!", "Hehe", "Oops", "Hurry up!", "GG"];

function EmoteBubble({ pid, className = "" }) {
  const e = useGameStore((s) => s.emotes[pid]);
  if (!e) return null;
  return <span key={e.at} className={`emote-bubble anim-pop absolute z-40 text-xs ${className}`}>{e.text}</span>;
}

function Opponent({ p, game, style, small, targetable, onPick, ring, danger }) {
  const speaking = useGameStore((s) => !!s.speaking[p.id]);
  const isTurn = game.status === "active" && game.turn?.playerId === p.id;
  const size = small ? "h-11 w-11" : "h-16 w-16";
  return (
    <button type="button" data-seat={p.id} disabled={!targetable} onClick={() => targetable && onPick(p.id)} style={style}
      className={`absolute z-10 flex -translate-x-1/2 flex-col items-center ${!p.alive ? "opacity-60 grayscale" : ""}`}>
      <span className={`name-tag mb-0.5 max-w-28 truncate ${small ? "text-[10px]" : "text-xs"} ${isTurn ? "!bg-sun !text-black" : ""}`}>{p.name}</span>
      <span className={`relative grid ${size} place-items-center rounded-full border-4 bg-[#fdf6e3] ${speaking ? "ring-4 ring-mint" : ""} ${danger ? "anim-turn !border-red-500 ring-4 ring-red-500/70" : isTurn ? "anim-turn border-sun" : targetable ? "anim-turn border-bubble" : "border-[#2a1a0e]"}`}
        style={ring != null ? { boxShadow: `0 0 0 4px #2a1a0e, 0 0 0 8px ${ring < 0.25 ? "#ef4444" : "#ffd23f"}`, background: `conic-gradient(${ring < 0.25 ? "#ef4444" : "#ffd23f"} ${ring * 360}deg, #fdf6e3 0)` } : undefined}>
        <Avatar id={p.avatar} className={small ? "h-7 w-7 text-[#2a1a0e]" : "h-10 w-10 text-[#2a1a0e]"} />
        {!p.alive && <Skull className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-black/70 p-0.5 text-red-300" />}
        {p.status === "disconnected" && p.alive && <WifiOff className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-black/70 p-0.5 text-white" />}
        <span className="absolute -bottom-1 -left-3 flex items-center gap-0.5 rounded-md border-2 border-[#2a1a0e] bg-[#e5483b] px-1 text-[11px] font-black">{p.handCount}<span className="inline-block h-3 w-2 rounded-[2px] border border-white/80" /></span>
        <span className="absolute -bottom-1 -right-3 flex gap-0.5">
          {p.crown > 0 && <Crown className="h-4 w-4 rounded bg-black/70 p-0.5" />}
          {p.barking && <Dog className="h-4 w-4 rounded bg-black/70 p-0.5" />}
          {p.takenBy && <Magnet className="h-4 w-4 rounded bg-black/70 p-0.5" />}
        </span>
      </span>
      {isTurn && game.turn.remaining > 1 && <span className="mt-0.5 rounded-full bg-bubble px-1.5 text-[10px] font-black">×{game.turn.remaining}</span>}
      <EmoteBubble pid={p.id} className="left-full top-4 ml-1" />
    </button>
  );
}

function MySeat({ me, handCount, small, ring }) {
  const [open, setOpen] = useState(false);
  if (!me) return null;
  return (
    <div className="absolute bottom-2 left-2 z-40 flex items-end gap-1">
      <div className="relative flex flex-col items-center">
        <span className={`name-tag mb-0.5 ${small ? "text-[10px]" : "text-xs"}`}>{me.name}</span>
        <span data-seat={me.id} className={`grid place-items-center rounded-full border-4 border-[#2a1a0e] bg-[#fdf6e3] ${small ? "h-12 w-12" : "h-20 w-20"} ${!me.alive ? "grayscale" : ""}`}
          style={ring != null ? { boxShadow: `0 0 0 4px #2a1a0e, 0 0 0 8px ${ring < 0.25 ? "#ef4444" : "#ffd23f"}`, background: `conic-gradient(${ring < 0.25 ? "#ef4444" : "#ffd23f"} ${ring * 360}deg, #fdf6e3 0)` } : undefined}>
          <Avatar id={me.avatar} className={`${small ? "h-8 w-8" : "h-12 w-12"} text-[#2a1a0e]`} />
        </span>
        <span className="mt-0.5 text-[10px] font-black text-white/80">{me.alive ? `${handCount} cards` : "Eliminated"}</span>
        <EmoteBubble pid={me.id} className="bottom-full left-1/2 mb-1 -translate-x-1/2" />
      </div>
      <div className="relative">
        <button className="emote-bubble !px-2 text-sm" aria-label="Send a reaction" onClick={() => setOpen((v) => !v)}>…</button>
        {open && (
          <div className="anim-pop absolute bottom-full left-0 mb-2 grid w-40 grid-cols-2 gap-1 rounded-xl bg-black/80 p-1.5">
            {EMOTES.map((t) => <button key={t} className="rounded-lg bg-white px-1 py-1 text-xs font-black text-[#2a1a0e] hover:bg-sun" onClick={() => { request("emote", { emote: t }).catch(() => {}); setOpen(false); }}>{t}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}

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

const isIOS = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const isInstalled = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true);

async function goLandscape() {
  if (isIOS() && !isInstalled()) {
    useGameStore.getState().toast("On iPhone: tap Share → Add to Home Screen, then open the app from its icon for full screen.", "bad");
    return;
  }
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
  const lowH = useMedia("(max-height: 420px)");
  const tallScreen = useMedia("(min-height: 640px)");
  const portraitPhone = useMedia("(orientation: portrait) and (max-width: 640px)");
  const shuffling = useGameStore((s) => s.fx.some((f) => f.type === "shuffle"));
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [musicOn, setMusicState] = useState(isMusicOn());
  // music needs a user gesture to start on mobile; stop it when leaving the table
  useEffect(() => {
    const go = () => music.start();
    window.addEventListener("pointerdown", go, { once: true });
    return () => { window.removeEventListener("pointerdown", go); music.stop(); };
  }, []);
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

  // lock the page: the table is a fixed full-screen scene, so no scrollbars or pull-to-refresh bounce
  useEffect(() => { document.documentElement.classList.add("game-lock"); return () => document.documentElement.classList.remove("game-lock"); }, []);
  const theme = useGameStore((s) => s.theme);
  const setTheme = useGameStore((s) => s.setTheme);
  const [themeMenu, setThemeMenu] = useState(false);
  const spectator = !!useGameStore((s) => s.session?.spectator);
  const boomNow = useGameStore((s) => s.fx.some((f) => f.type === "boom"));
  const explodingNow = game.status === "active" && game.prompt?.type === "explosion";
  const alertNow = useGameStore((s) => s.alert);
  const [guide, setGuide] = useState(false);
  const removeVotes = useGameStore((s) => s.removeVotes);
  const offline = game.status === "active" ? opponents.filter((p) => p.status === "disconnected" && p.alive) : [];
  const sortHand = () => { const k = (c) => `${cardDef(registry, c.type).kind}|${c.type}`; const ids = [...hand].sort((a, b) => k(a).localeCompare(k(b))).map((c) => c.id); gameAction("arrange_hand", { cardIds: ids }); };
  const paused = game.paused;
  const isHostNow = room?.hostId === myId;
  const [safeDraw, setSafeDraw] = useState(() => typeof window === "undefined" || localStorage.getItem("ek_safedraw") !== "0");
  const coarse = useMedia("(pointer: coarse)");
  const holdToDraw = coarse && safeDraw;
  const [holding, setHolding] = useState(false);
  const holdT = useRef(null);
  const startHold = () => { if (!drawable) return; setHolding(true); clearTimeout(holdT.current); holdT.current = setTimeout(() => { setHolding(false); try { navigator.vibrate?.(30); } catch {} gameAction("draw_card"); }, 450); };
  const endHold = () => { clearTimeout(holdT.current); setHolding(false); };
  // keep the screen on while playing
  useEffect(() => {
    let lock; const get = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch {} };
    get(); const vis = () => { if (document.visibilityState === "visible") get(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); lock?.release?.().catch(() => {}); };
  }, []);
  // music follows the pause
  useEffect(() => { if (paused) music.stop(); else if (isMusicOn()) music.start(); }, [!!paused]); // eslint-disable-line react-hooks/exhaustive-deps
  // last-5-seconds ticks on my turn
  useEffect(() => { if (myTurn && turnLeft != null && turnLeft > 0 && turnLeft <= 5 && !paused) sfx.tick(); }, [turnLeft]); // eslint-disable-line react-hooks/exhaustive-deps
  const ringPct = (id) => (turnTotal && turnLeft != null && game.status === "active" && game.turn?.playerId === id ? Math.min(1, turnLeft / (turnTotal / 1000)) : null);
  const compact = short || portraitPhone;
  const pileSize = lowH ? "sm" : compact ? "ms" : "md";
  const peek = game.you?.peek;
  const showPeek = !!peek && peek.at !== peekSeen;
  const kittens = game.kittensLeft || 0;
  const pct = game.deckCount ? (kittens / game.deckCount) * 100 : 0;
  const seats = arcPositions(opponents.length);
  useEffect(() => { music.setIntensity(pct / 40); }, [pct]);
  const pickTarget = (id) => { const ex = { ...picker.ex, targetId: id }; setPicker(null); if (plan.needs.named && ex.named === undefined) setPicker({ mode: "named", ex }); else send(ex); };
  const topDiscard = game.discardTop[game.discardTop.length - 1];

  return (
    <div className={`game-root select-none overflow-hidden ${boomNow ? "screenshake" : ""}`}>
      <KitchenTable theme={theme} />
      <FlyLayer />
      {explodingNow && <div className="vignette-pulse pointer-events-none fixed inset-0 z-[55]" />}
      <Toasts /><FxLayer /><NoticeModal /><DrawnCard />

      {/* corners */}
      <div className="absolute left-2 top-2 z-30 flex items-center gap-2">
        <button className="wood-sign text-xs sm:text-sm" onClick={() => setLeaveAsk(true)}>LEAVE GAME</button>
        <span className="hidden rounded bg-black/40 px-1.5 text-xs font-black text-sun sm:inline">{room?.code}</span>
      </div>
      <div className="hdr-group absolute right-2 top-2 z-30 flex items-center gap-1">
        {!connected && <span className="rounded-full bg-red-600 px-2 py-1 text-xs font-black">Reconnecting…</span>}
        {!(typeof window !== "undefined" && isInstalled()) && <button className="btn btn-ghost btn-sm" aria-label="Full screen, landscape" onClick={goLandscape}><Maximize className="h-4 w-4" /></button>}
        <div className="relative">
          <button className="btn btn-ghost btn-sm" aria-label="Table theme" onClick={() => setThemeMenu((v) => !v)}><Palette className="h-4 w-4" /></button>
          {themeMenu && (
            <div className="anim-pop absolute right-0 top-full z-50 mt-1 w-44 rounded-xl bg-black/85 p-1.5">
              {THEMES.map(([k, label]) => <button key={k} className={`block w-full rounded-lg px-2 py-1.5 text-left text-sm font-black ${theme === k ? "bg-sun text-black" : "hover:bg-white/15"}`} onClick={() => { setTheme(k); setThemeMenu(false); }}>{label}</button>)}
            </div>
          )}
        </div>
        <RoomTools />
        <button className="btn btn-ghost btn-sm" aria-label="Card guide" onClick={() => setGuide(true)}><CircleHelp className="h-4 w-4" /></button>
        <button className="btn btn-ghost btn-sm" onClick={() => setShowLog((v) => !v)}>Log</button>
        {isHostNow && game.status === "active" && <button className="btn btn-ghost btn-sm" aria-label={paused ? "Resume game" : "Pause game"} onClick={() => request(paused ? "resume_game" : "pause_game").catch((e) => useGameStore.getState().toast(e?.message || "Could not pause", "bad"))}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>}
        {coarse && <button className="btn btn-ghost btn-sm" aria-label="Hold-to-draw" title={safeDraw ? "Hold-to-draw is ON" : "Hold-to-draw is OFF"} onClick={() => { localStorage.setItem("ek_safedraw", safeDraw ? "0" : "1"); setSafeDraw(!safeDraw); }}>{safeDraw ? <ShieldCheck className="h-4 w-4" /> : <ShieldOff className="h-4 w-4 opacity-50" />}</button>}
        <button className={`btn btn-ghost btn-sm ${musicOn ? "" : "opacity-40"}`} aria-label={musicOn ? "Turn music off" : "Turn music on"} onClick={() => { setMusicOn(!musicOn); setMusicState(!musicOn); }}><Music className="h-4 w-4" /></button>
        <button className="btn btn-ghost btn-sm" onClick={() => { setMuted(!muted); setMutedState(!muted); }} aria-label="toggle sound">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
      </div>
      {portraitPhone && <button className="absolute inset-x-3 top-[62%] z-30 rounded-xl bg-black/60 px-3 py-1 text-xs font-bold" onClick={goLandscape}>Turn your phone sideways for the full table.</button>}

      {/* opponents around the top of the table */}
      {opponents.map((p, i) => (
        <Opponent key={p.id} p={p} game={game} style={seats[i]} small={compact} ring={ringPct(p.id)} danger={alertNow?.fromId === p.id}
          targetable={needsTarget && ((picker.kind === "dead") === !p.alive)} onPick={pickTarget} />
      ))}

      {/* centre: meter, deck, discard, turn note */}
      <div className={`absolute left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center ${lowH ? "top-[47%] gap-2" : compact ? "top-[44%] gap-2" : "top-[45%] gap-5"}`}>
        <ChanceMeter pct={pct} small={compact} />
        <div className="flex flex-col items-center">
          <button type="button" disabled={!drawable} aria-label="Draw a card"
            onClick={() => { if (!holdToDraw) gameAction("draw_card"); }}
            onPointerDown={() => holdToDraw && startHold()} onPointerUp={endHold} onPointerLeave={endHold} onPointerCancel={endHold} onContextMenu={(e) => e.preventDefault()}
            data-pile="deck"
            className={`relative touch-none rounded-2xl transition ${drawable ? "anim-turn cursor-pointer hover:scale-105" : "cursor-default"} ${holding ? "scale-95" : ""}`}>
            {holding && <span className="absolute inset-x-1 bottom-1 z-10 h-2 overflow-hidden rounded-full bg-black/60"><span className="hold-fill block h-full bg-sun" /></span>}
            <CardBack size={pileSize} />
            {shuffling && <><CardBack size={pileSize} className="anim-riffle-l pointer-events-none !absolute inset-0" /><CardBack size={pileSize} className="anim-riffle-r pointer-events-none !absolute inset-0" /></>}
          </button>
          <span className="mt-1 whitespace-nowrap rounded bg-black/70 px-2 text-[11px] font-black">{drawable && holdToDraw ? "HOLD TO DRAW" : `${game.deckCount} CARDS LEFT`}</span>
          {peek && !showPeek && <button className="mt-1 inline-flex items-center gap-1 rounded-full bg-violet-700 px-2 py-0.5 text-[11px] font-black" onClick={() => setPeekSeen(-1)}><Eye className="h-3.5 w-3.5" /> Top {peek.cards.length}</button>}
        </div>
        <div className="flex flex-col items-center" data-pile="discard">
          {topDiscard ? <CardFace type={topDiscard} size={pileSize} onClick={() => setPreview(topDiscard)} />
            : <div className={`flex items-center justify-center rounded-2xl border-2 border-dashed border-black/30 text-xs text-black/40 ${lowH ? "h-24 w-[68px]" : compact ? "h-[128px] w-[86px]" : "h-[172px] w-[112px]"}`}>discard</div>}
          <span className="mt-1 rounded bg-black/70 px-2 text-[11px] font-black">{game.discardCount} played</span>
        </div>
        {game.status === "ended"
          ? <TurnNote mine={false} name="Game over" small={compact} />
          : <TurnNote mine={myTurn} name={currentName} remaining={game.turn?.remaining} seconds={game.status === "active" ? turnLeft : null} small={compact} />}
      </div>

      {/* banners float over the top of the table */}
      <div className="absolute left-1/2 top-[26%] z-30 w-[min(560px,80vw)] -translate-x-1/2 space-y-1.5">
        {alertNow && (
          <div className="pointer-events-none anim-shake flex justify-center">
            <span className="rounded-2xl border-4 border-[#2a1a0e] bg-red-600 px-4 py-2 text-center text-base font-black text-white shadow-2xl sm:text-2xl">{alertNow.who} {alertNow.text}</span>
          </div>
        )}
        <NopeBar game={game} hand={hand} myId={myId} registry={registry} />
        {game.prompt && !game.prompt.yours && <div className="rounded-2xl bg-black/70 px-3 py-2 text-center text-sm font-bold">{game.prompt.label}</div>}
        {offline.map((p) => {
          const v = removeVotes[p.id];
          return (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-2xl bg-black/75 px-3 py-1 text-xs font-bold sm:text-sm">
              <span className="min-w-0 truncate">{p.name} is offline{v ? ` · ${v.votes}/${v.need} votes` : ""}</span>
              <button className="btn btn-danger btn-sm shrink-0" onClick={() => request("vote_remove", { playerId: p.id }).catch((e) => useGameStore.getState().toast(e?.message || "Could not vote", "bad"))}><UserX className="mr-1 inline h-4 w-4" />{isHostNow ? "Remove" : "Vote out"}</button>
            </div>
          );
        })}
        {game.topFaceUp && <div className="anim-pop rounded-full bg-violet-700 px-3 py-1 text-center text-xs font-black">Top card is the face-up Imploding Kitten!</div>}
      </div>

      {/* me: avatar + emotes (bottom-left) */}
      <MySeat me={me} handCount={hand.length} small={compact} ring={ringPct(myId)} />

      {/* actions (bottom-right) */}
      <div className={`absolute right-2 top-[56%] z-50 flex -translate-y-1/2 flex-col items-end gap-1.5 ${spectator ? "hidden" : ""}`}>
        {!plan.valid && sel.length > 0 && <span className="max-w-52 rounded-lg bg-black/70 px-2 py-1 text-right text-[11px] font-bold">{plan.hint}</span>}
        <div className="flex gap-1.5">
          {hand.length > 1 && <button className="btn btn-ghost btn-sm" title="Sort your hand" aria-label="Sort your hand" onClick={sortHand}><ArrowDownAZ className="h-4 w-4" /></button>}
          {hand.length > 1 && <button className="btn btn-ghost btn-sm" title="Mix up your hand" aria-label="Mix up your hand" onClick={() => mixHand(hand)}><Shuffle className="h-4 w-4" /></button>}
          {sel.length > 0 && <button className="btn btn-ghost btn-sm" aria-label="View selected card" onClick={() => { const c = hand.find((x) => x.id === sel[sel.length - 1]); if (c) setPreview(c.type); }}><Eye className="h-4 w-4" /></button>}
          {sel.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setSel([])}>Clear</button>}
        </div>
        {sel.length > 0 && <button className={`btn ${plan.nope ? "btn-danger" : "btn-primary"} !px-5 text-base`} disabled={!plan.valid} onClick={play}>{plan.valid ? plan.label : "Play"}</button>}
      </div>

      {/* hand: fanned, half off the bottom edge */}
      <div data-hand className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto max-w-6xl ${portraitPhone ? "translate-y-[30%] px-14" : compact ? "translate-y-[30%] px-28" : "translate-y-[26%] px-32"}`}>
        {hand.length === 0
          ? <p className="mb-[12%] text-center text-sm font-bold text-white/80">{spectator ? "You are watching this game." : me?.alive ? "Your hand is empty. Draw a card!" : "You are out – watch the chaos unfold."}</p>
          : <Hand hand={hand} sel={sel} onToggle={toggle} onPreview={setPreview} size={compact ? "md" : "lg"} fan />}
      </div>

      {guide && <CardGuide types={game.cardTypes} registry={registry} onClose={() => setGuide(false)} />}
      {paused && (
        <div className="fixed inset-0 z-[85] grid place-items-center bg-black/70 backdrop-blur-sm">
          <div className="anim-pop mx-4 rounded-3xl border-4 border-[#2a1a0e] bg-[#fff3c4] p-6 text-center text-[#2a1a0e] shadow-2xl">
            <Pause className="mx-auto h-12 w-12" />
            <h2 className="mt-2 text-3xl font-black">PAUSED</h2>
            <p className="mt-1 text-sm font-bold">{paused.byName} paused the game.</p>
            <button className="btn btn-pink mt-3 w-full" onClick={() => useGameStore.getState().setChatOpen(true)}>Open chat</button>
            {isHostNow
              ? <button className="btn btn-primary mt-4 w-full" onClick={() => request("resume_game").catch(() => {})}><Play className="mr-1 inline h-4 w-4" /> Resume</button>
              : <p className="mt-3 text-xs font-semibold opacity-70">Waiting for the host to resume…</p>}
          </div>
        </div>
      )}
      {showPeek && (
        <Modal title={`Top ${peek.cards.length} cards of the draw pile`} wide onClose={() => setPeekSeen(peek.at)}>
          <p className="mb-2 text-xs text-white/70">Left is the next card drawn. Tap a card to read it.</p>
          <div className="flex flex-wrap justify-center gap-2 pb-1">
            {peek.cards.map((c, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <CardFace type={c.type} size={lowH ? "sm" : "ms"} faceUp={c.faceUp} onClick={() => setPreview(c.type)} />
                <span className="rounded-full bg-black/50 px-2 text-[11px] font-black">{i === 0 ? "Next" : `#${i + 1}`}</span>
              </div>
            ))}
          </div>
          <button className="btn btn-primary mt-3 w-full" onClick={() => setPeekSeen(peek.at)}>Got it</button>
        </Modal>
      )}
      {preview && (
        <Modal wide onClose={() => setPreview(null)} z={70}>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
            <CardFace type={preview} size={tallScreen ? "xl" : "lg"} />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <h3 className="text-2xl font-black text-sun">{cardDef(registry, preview).name}</h3>
              {CARD_ART[preview] && <p className="mt-1 text-sm italic text-white/60">{CARD_ART[preview].flavor}</p>}
              <p className="mt-3 text-base font-bold leading-snug">{cardDef(registry, preview).desc}</p>
              {CARD_ART[preview] && <p className="mt-2 text-xs font-black uppercase tracking-wide text-white/50">{CARD_ART[preview].expansion} expansion</p>}
              <button className="btn btn-primary mt-4 w-full" onClick={() => setPreview(null)}>Close</button>
            </div>
          </div>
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
        {isHost ? <div className="grid gap-2"><button className="btn btn-primary" onClick={() => request("rematch").catch((e) => useGameStore.getState().toast(e?.message || "Could not start a rematch", "bad"))}>Rematch (same players)</button><button className="btn btn-ghost" onClick={() => request("return_to_lobby").catch(() => {})}>Back to lobby</button></div> : <p className="text-center text-xs text-white/60">Waiting for the host to start another round…</p>}
        <a className="btn btn-ghost" href="/history">Game history</a>
        <button className="btn btn-ghost" onClick={onLeave}>Leave room</button>
      </div>
    </Modal>
  );
}
