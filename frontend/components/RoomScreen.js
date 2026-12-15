"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useGameStore } from "../store/useGameStore";
import { useRegistry } from "../hooks/useRegistry";
import { reconnectSaved, leaveRoom } from "../lib/socket";
import { BombCat, Logo } from "./Art";
import JoinForm from "./JoinForm";
import Lobby from "./Lobby";
import GameTable from "./GameTable";
import { Toasts } from "./Overlays";

export default function RoomScreen() {
  const params = useParams();
  const router = useRouter();
  const code = String(params.code || "").toUpperCase().slice(0, 6);
  const registry = useRegistry();
  const session = useGameStore((s) => s.session);
  const room = useGameStore((s) => s.room);
  const game = useGameStore((s) => s.game);
  const kicked = useGameStore((s) => s.kicked);
  const setKicked = useGameStore((s) => s.setKicked);
  const [phase, setPhase] = useState("boot"); // boot | join | ready
  const [bootMsg, setBootMsg] = useState("Connecting to the game server…");

  useEffect(() => {
    let off = false;
    if (session && session.roomCode === code && room) { setPhase("ready"); return; }
    const slow = setTimeout(() => setBootMsg("Waking up the free server… this can take up to a minute"), 4000);
    reconnectSaved(code).then((ok) => { if (!off) setPhase(ok ? "ready" : "join"); }).catch(() => { if (!off) setPhase("join"); });
    return () => { off = true; clearTimeout(slow); };
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (session && session.roomCode === code && room) setPhase("ready"); }, [session, room, code]);
  useEffect(() => { if (!session && phase === "ready") setPhase("join"); }, [session, phase]);

  if (kicked) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <BombCat className="w-48" mood="scared" />
        <h1 className="text-2xl font-black">You were kicked from the room</h1>
        <button className="btn btn-primary" onClick={() => { setKicked(false); router.push("/"); }}>Back home</button>
      </main>
    );
  }
  if (phase === "boot") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="anim-float w-40"><BombCat className="w-full" /></div>
        <p className="font-black text-sun">{bootMsg}</p>
        <Toasts />
      </main>
    );
  }
  if (phase === "join" || !session || !room) {
    return (
      <main className="mx-auto min-h-dvh max-w-md px-4 py-6">
        <Toasts />
        <Link href="/"><Logo /></Link>
        <div className="panel mt-6 p-5">
          <h1 className="mb-1 text-2xl font-black text-sun">Join room <span className="tracking-widest text-ember">{code}</span></h1>
          <p className="mb-4 text-sm text-white/60">You were invited to a game. Pick a nickname and avatar.</p>
          <JoinForm code={code} onJoined={() => setPhase("ready")} />
        </div>
      </main>
    );
  }
  if (!registry) return <main className="flex min-h-dvh items-center justify-center font-black text-sun">Loading card database…</main>;
  if ((room.status === "playing" || room.status === "ended") && game) return <GameTable />;
  if (room.status === "waiting" && session?.spectator) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <BombCat className="w-40" />
        <h1 className="text-2xl font-black text-sun">The game is over</h1>
        <p className="text-white/70">The players are back in the lobby. You can join the next game from the invite link.</p>
        <button className="btn btn-primary" onClick={async () => { await leaveRoom(); router.push("/"); }}>Back home</button>
      </main>
    );
  }
  if (room.status === "waiting") return <Lobby />;
  return <main className="flex min-h-dvh items-center justify-center font-black text-sun">Loading game…</main>;
}
