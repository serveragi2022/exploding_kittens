"use client";
import { useEffect, useState } from "react";
import { AvatarPicker, Field } from "./ui";
import { AVATARS } from "../lib/config";
import { api } from "../lib/api";
import { joinRoom, watchRoom } from "../lib/socket";
import { loadProfile, saveProfile } from "../lib/session";

export default function JoinForm({ code: fixedCode, onJoined, showPublic }) {
  const [code, setCode] = useState(fixedCode || "");
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(null);
  const [publicRooms, setPublicRooms] = useState([]);

  useEffect(() => { const p = loadProfile(); if (p.nickname) setNickname(p.nickname); if (p.avatar) setAvatar(p.avatar); }, []);
  useEffect(() => {
    if (!showPublic) return;
    api("/api/rooms/public").then((r) => setPublicRooms(r.rooms || [])).catch(() => {});
  }, [showPublic]);
  useEffect(() => {
    setInfo(null);
    if (code.length !== 6) return;
    let off = false;
    api(`/api/rooms/${code}`).then((r) => { if (!off) { setInfo(r); setError(""); } }).catch((e) => { if (!off) { setInfo(null); setError(e.status === 404 ? "Room not found. Check the code and try again." : ""); } });
    return () => { off = true; };
  }, [code]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await joinRoom({ roomCode: code, nickname, avatar, password });
      saveProfile({ nickname, avatar });
      onJoined && onJoined(res.roomCode);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {!fixedCode && (
        <Field label="Room code">
          <input className="input text-center text-2xl font-black uppercase tracking-[.35em]" maxLength={6} value={code} placeholder="ABC123" autoCapitalize="characters" autoComplete="off"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
        </Field>
      )}
      {info && <p className="rounded-xl bg-mint/15 p-2 text-sm font-bold">{info.name} · {info.players}/{info.maxPlayers} players{info.status !== "waiting" ? " · already started" : ""}</p>}
      <Field label="Nickname"><input className="input" maxLength={20} value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Captain Whiskers" required /></Field>
      <Field label="Avatar"><AvatarPicker value={avatar} onChange={setAvatar} avatars={AVATARS} /></Field>
      {(info ? info.hasPassword : true) && (
        <Field label={info?.hasPassword ? "Room password (required)" : "Room password (if the room has one)"}>
          <input className="input" type="password" maxLength={40} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
        </Field>
      )}
      {(error === "This game has already started." || (info && info.status && info.status !== "waiting")) && code.length === 6 && (
        <button type="button" className="btn btn-ghost w-full" disabled={busy} onClick={async () => { setBusy(true); try { await watchRoom({ roomCode: code, password }); onJoined && onJoined(code); } catch (err) { setError(err.message); } finally { setBusy(false); } }}>Watch the game as a spectator</button>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-500/25 p-2 text-sm font-bold">{error}</p>}
      <button className="btn btn-primary w-full text-lg" disabled={busy || code.length !== 6 || !nickname.trim()}>{busy ? "Joining…" : "Join the chaos"}</button>
      {showPublic && publicRooms.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-extrabold uppercase tracking-wider text-white/60">Public rooms</h4>
          <div className="space-y-1.5">
            {publicRooms.map((r) => (
              <button type="button" key={r.code} onClick={() => setCode(r.code)} className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-left hover:bg-white/20">
                <span className="font-bold">{r.hasPassword ? "" : ""} {r.name}</span><span className="text-xs font-black text-sun">{r.players}/{r.maxPlayers} · {r.code}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
