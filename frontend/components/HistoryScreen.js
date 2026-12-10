"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "../lib/api";
import { Logo } from "./Art";

const fmt = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`; };

export default function HistoryScreen() {
  const [games, setGames] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/api/history?limit=40").then((r) => setGames(r.games)).catch((e) => setError(e.message)); }, []);
  return (
    <main className="mx-auto min-h-dvh max-w-4xl px-4 py-5">
      <header className="mb-6 flex items-center justify-between"><Link href="/"><Logo /></Link><Link href="/" className="btn btn-ghost btn-sm">← Home</Link></header>
      <h1 className="mb-4 text-3xl font-black text-sun">Game history</h1>
      {error && <p className="rounded-xl bg-red-500/25 p-3 font-bold">{error}</p>}
      {!games && !error && <p className="text-white/60">Loading… (the free server may be waking up)</p>}
      {games && games.length === 0 && <p className="panel p-6 text-center font-bold text-white/70">No finished games yet. Go explode some friends!</p>}
      <div className="space-y-3">
        {games?.map((g) => (
          <article key={g.id} className="panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-black">{g.winnerName || "No winner"} <span className="text-sm font-bold text-white/50">won in {g.roomName || "a room"}</span></h2>
              <span className="text-xs font-bold text-white/50">{new Date(g.createdAt).toLocaleString()}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-sm font-bold">
              <span className="rounded-full bg-white/10 px-3 py-1">{fmt(g.durationMs)}</span>
              <span className="rounded-full bg-white/10 px-3 py-1">{g.totalCardsPlayed} cards played</span>
              <span className="rounded-full bg-white/10 px-3 py-1">{g.players.length} players</span>
            </div>
            <p className="mt-2 text-sm text-white/70"><b>Players:</b> {g.players.map((p) => p.name).join(" · ")}</p>
            {g.eliminationOrder.length > 0 && <p className="mt-1 text-sm text-white/70"><b>Elimination order:</b> {g.eliminationOrder.map((e) => `${e.order}. ${e.name}`).join(" → ")}</p>}
          </article>
        ))}
      </div>
    </main>
  );
}
