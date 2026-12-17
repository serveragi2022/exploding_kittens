"use client";
import { Avatar } from "./Icons";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useGameStore } from "../store/useGameStore";
import { AvatarPicker, Badge, Field, Modal } from "./ui";
import SettingsEditor, { DeckSummary } from "./SettingsEditor";
import { AVATARS } from "../lib/config";
import { leaveRoom, request } from "../lib/socket";
import { Toasts } from "./Overlays";
import RoomTools from "./RoomTools";
import { BombCat } from "./Art";

export default function Lobby() {
  const router = useRouter();
  const room = useGameStore((s) => s.room);
  const session = useGameStore((s) => s.session);
  const registry = useGameStore((s) => s.registry);
  const toast = useGameStore((s) => s.toast);
  const myId = session.playerId;
  const me = room.players.find((p) => p.id === myId);
  const isHost = room.hostId === myId;
  const [draft, setDraft] = useState(room.settings);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [kickAsk, setKickAsk] = useState(null);
  const [qr, setQr] = useState(false);
  const [botLevel, setBotLevel] = useState("normal");
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState("");
  const timer = useRef(null);
  const editing = useRef(false);

  useEffect(() => { if (!editing.current) setDraft(room.settings); }, [room.settings]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const invite = typeof window !== "undefined" ? `${window.location.origin}/room/${room.code}` : "";
  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg, "good"); } catch { toast("Copy failed – select and copy manually", "error"); } };
  const act = (event, payload) => request(event, payload).catch((e) => toast(e.message, "error"));

  function changeSettings(next) {
    setDraft(next);
    editing.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => { await act("update_settings", { settings: next }); editing.current = false; }, 350);
  }

  const connected = room.players.filter((p) => p.connected);
  const notReady = connected.filter((p) => !p.isReady && p.id !== room.hostId);
  const canStart = isHost && connected.length >= 2 && notReady.length === 0 && room.deck?.ok;
  const startHint = !isHost ? "Waiting for the host to start…" : connected.length < 2 ? "Need at least 2 active players" : notReady.length ? `Waiting for: ${notReady.map((p) => p.nickname).join(", ")}` : room.deck && !room.deck.ok ? "Fix the deck problems below" : "Everyone is ready!";

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-3 pb-10 pt-4">
      <Toasts />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-sun sm:text-3xl">{room.name}</h1>
          <p className="text-sm font-bold text-white/60">Waiting lobby · {room.isPublic ? "public" : "private"}{room.hasPassword ? " · password" : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-2xl bg-black/40 px-4 py-2 text-center"><div className="text-[10px] font-extrabold uppercase tracking-widest text-white/50">Room code</div><div className="text-3xl font-black tracking-[.3em] text-ember">{room.code}</div></div>
          <div className="flex flex-col gap-1.5">
            <button className="btn btn-yellow btn-sm" onClick={() => copy(invite, "Invite link copied!")}>Copy invite link</button>
            <button className="btn btn-ghost btn-sm" onClick={() => copy(room.code, "Room code copied")}>Copy code</button>
            <RoomTools />
            <button className="btn btn-ghost btn-sm" onClick={() => setQr(true)}>QR code</button>
          </div>
        </div>
      </header>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        {/* players */}
        <section className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-black">Players <span className="text-sun">{room.players.length}/{room.maxPlayers}</span></h2>
            <Badge color={room.players.length >= room.maxPlayers ? "bg-red-600" : "bg-emerald-600"}>{room.players.length >= room.maxPlayers ? "Full" : "Open"}</Badge>
          </div>
          <ul className="space-y-2">
            {room.players.map((p) => (
              <li key={p.id} className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-2 ${p.id === myId ? "border-sun/60 bg-sun/10" : "border-white/10 bg-black/20"} ${p.connected ? "" : "opacity-50"}`}>
                <Avatar id={p.avatar} className="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-black"><span className="truncate">{p.nickname}</span>{p.isHost && <Badge color="bg-sun text-black">Host</Badge>}{p.id === myId && <Badge>You</Badge>}{p.isBot && <Badge color="bg-sky text-black">Bot · {p.botLevel || "normal"}</Badge>}</div>
                  <div className="text-xs font-bold text-white/60">{p.isBot ? "Always ready" : !p.connected ? "Disconnected" : p.isReady ? "Ready" : "Not ready"}</div>
                </div>
                {isHost && p.id !== myId && <button className="btn btn-danger btn-sm" onClick={() => (p.isBot ? act("kick_player", { playerId: p.id }) : setKickAsk(p))}>{p.isBot ? "Remove" : "Kick"}</button>}
              </li>
            ))}
          </ul>
            {isHost && room.players.length < room.maxPlayers && <div className="mt-3 flex gap-2">
              <select className="input !w-auto" value={botLevel} onChange={(e) => setBotLevel(e.target.value)} aria-label="Bot level">
                <option value="easy">Easy bot</option><option value="normal">Normal bot</option><option value="smart">Smart bot</option>
              </select>
              <button className="btn btn-ghost flex-1" onClick={() => act("add_bot", { level: botLevel })}>+ Add a bot player</button>
            </div>}
          <div className="mt-4 grid gap-2">
            {!isHost && <button className={`btn text-lg ${me?.isReady ? "btn-ghost" : "btn-mint"}`} onClick={() => act("player_ready", { ready: !me?.isReady })}>{me?.isReady ? "Not ready" : "I'm ready!"}</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setAvatarOpen((v) => !v)}>Change avatar</button>
            {avatarOpen && <AvatarPicker value={me?.avatar} avatars={AVATARS} onChange={(a) => act("change_avatar", { avatar: a })} />}
            <button className="btn btn-ghost btn-sm" onClick={async () => { await leaveRoom(); router.push("/"); }}>Leave room</button>
          </div>
          <div className="mt-4 hidden justify-center lg:flex"><BombCat className="anim-float w-40 opacity-90" mood="scared" /></div>
        </section>

        {/* settings */}
        <section className="space-y-4">
          <div className="panel p-4">
            <h2 className="mb-3 text-xl font-black">Game settings {!isHost && <span className="text-xs font-bold text-white/50">(host controls these)</span>}</h2>
            {isHost && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <Field label="Room name"><input className="input" maxLength={40} defaultValue={room.name} onBlur={(e) => e.target.value.trim() && e.target.value !== room.name && act("update_settings", { roomName: e.target.value })} /></Field>
                <Field label={`Max players: ${room.maxPlayers}`}><input type="range" className="h-10 w-full accent-orange-400" min={Math.max(2, room.players.length)} max={15} value={room.maxPlayers} onChange={(e) => act("update_settings", { maxPlayers: Number(e.target.value) })} /></Field>
                <Field label="Visibility"><select className="input" value={room.isPublic ? "public" : "private"} onChange={(e) => act("update_settings", { isPublic: e.target.value === "public" })}><option value="private">Private</option><option value="public">Public (listed)</option></select></Field>
                <Field label="Room password"><div className="flex gap-2"><input className="input" type="password" maxLength={40} placeholder={room.hasPassword ? "•••• (set)" : "none"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /><button className="btn btn-ghost btn-sm" onClick={() => { act("update_settings", { password: pw }); setPw(""); toast(pw ? "Password updated" : "Password removed", "good"); }}>{pw ? "Set" : "Clear"}</button></div></Field>
              </div>
            )}
            {registry ? <SettingsEditor settings={draft} onChange={changeSettings} readOnly={!isHost} registry={registry} /> : <p>Loading…</p>}
          </div>
          <DeckSummary deck={room.deck} />
          <div className="panel p-4 text-center">
            <p className="mb-2 text-sm font-bold text-white/70">{startHint}</p>
            {isHost ? (
              <button className="btn btn-primary w-full text-xl" disabled={!canStart || busy} onClick={async () => { setBusy(true); await act("start_game"); setBusy(false); }}>{busy ? "Shuffling…" : "Start game"}</button>
            ) : <div className="text-4xl"></div>}
          </div>
        </section>
      </div>

      {qr && <QrModal url={invite} code={room.code} onClose={() => setQr(false)} />}
      {kickAsk && (
        <Modal title={`Kick ${kickAsk.nickname}?`} onClose={() => setKickAsk(null)}>
          <div className="grid grid-cols-2 gap-2"><button className="btn btn-ghost" onClick={() => setKickAsk(null)}>Cancel</button><button className="btn btn-danger" onClick={() => { act("kick_player", { playerId: kickAsk.id }); setKickAsk(null); }}>Kick</button></div>
        </Modal>
      )}
    </main>
  );
}

function QrModal({ url, code, onClose }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { import("qrcode").then((m) => (m.default || m).toDataURL(url, { margin: 1, width: 320, color: { dark: "#2a1a0e", light: "#ffffff" } })).then(setSrc).catch(() => {}); }, [url]);
  return (
    <Modal title="Scan to join" onClose={onClose}>
      <div className="flex flex-col items-center gap-3">
        {src ? <img src={src} alt={`QR code to join room ${code}`} className="h-64 w-64 rounded-2xl bg-white p-2" /> : <div className="h-64 w-64 animate-pulse rounded-2xl bg-white/10" />}
        <div className="text-3xl font-black tracking-[.3em] text-sun">{code}</div>
        <p className="text-center text-xs text-white/60">Point a phone camera at the code, or open the invite link.</p>
        <button className="btn btn-primary w-full" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
