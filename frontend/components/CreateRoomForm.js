"use client";
import { useEffect, useState } from "react";
import { AvatarPicker, Field } from "./ui";
import SettingsEditor, { defaultSettings } from "./SettingsEditor";
import { AVATARS } from "../lib/config";
import { createRoom } from "../lib/socket";
import { loadProfile, saveProfile } from "../lib/session";
import { useGameStore } from "../store/useGameStore";

export default function CreateRoomForm({ onCreated }) {
  const registry = useGameStore((s) => s.registry);
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [roomName, setRoomName] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [isPublic, setIsPublic] = useState(false);
  const [password, setPassword] = useState("");
  const [settings, setSettings] = useState(defaultSettings());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { const p = loadProfile(); if (p.nickname) setNickname(p.nickname); if (p.avatar) setAvatar(p.avatar); }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await createRoom({ nickname, avatar, roomName, maxPlayers, isPublic, password, settings });
      saveProfile({ nickname, avatar });
      onCreated(res.roomCode);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your nickname"><input className="input" maxLength={20} required value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Captain Whiskers" /></Field>
        <Field label="Room name"><input className="input" maxLength={40} value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Friday night chaos" /></Field>
      </div>
      <Field label="Avatar"><AvatarPicker value={avatar} onChange={setAvatar} avatars={AVATARS} /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={`Max players: ${maxPlayers}`}>
          <input type="range" min={2} max={15} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} className="h-10 w-full accent-orange-400" />
          {maxPlayers > 5 && <span className="block text-[11px] font-bold text-sun">House rules (beyond the official 5)</span>}
        </Field>
        <Field label="Visibility">
          <select className="input" value={isPublic ? "public" : "private"} onChange={(e) => setIsPublic(e.target.value === "public")}>
            <option value="private">Private (code / link only)</option><option value="public">Public (listed)</option>
          </select>
        </Field>
        <Field label="Password (optional)"><input className="input" type="password" maxLength={40} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
      </div>
      {registry ? <SettingsEditor settings={settings} onChange={setSettings} registry={registry} /> : <p className="text-sm text-white/60">Loading card database… (the free server may be waking up)</p>}
      {error && <p role="alert" className="rounded-xl bg-red-500/25 p-2 text-sm font-bold">{error}</p>}
      <button className="btn btn-primary w-full text-lg" disabled={busy || !nickname.trim()}>{busy ? "Creating…" : "Create room"}</button>
    </form>
  );
}
