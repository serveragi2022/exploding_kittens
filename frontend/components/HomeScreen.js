"use client";
import { Target, Hand, LifeBuoy, Ban, Cat, Puzzle } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BombCat, FloatingBits, Logo } from "./Art";
import { Modal } from "./ui";
import CreateRoomForm from "./CreateRoomForm";
import JoinForm from "./JoinForm";
import { useRegistry } from "../hooks/useRegistry";
import { useGameStore } from "../store/useGameStore";
import { Toasts } from "./Overlays";

const STEPS = [
  [Target, "The goal", "Be the last cat standing. Somewhere in the draw pile lurk Exploding Kittens. Draw one without a Defuse and you are out!"],
  [Hand, "Your turn", "Play as many cards as you like (or none), then END your turn by drawing the top card. Skip, Attack and friends can let you dodge the draw."],
  [LifeBuoy, "Defuse!", "Drew a kitten? Play Defuse and secretly slide the kitten back into the pile wherever you like. Hide it deep… or right on top for the next victim."],
  [Ban, "Nope!", "Any action can be cancelled by a Nope – even out of turn – and a Nope can be Noped. Kittens and Defuse can never be stopped."],
  [Cat, "Cat combos", "2 matching cards steal a random card. 3 matching cards let you NAME a card to steal. 5 different cards let you grab anything from the discard pile. Feral cats are wild."],
  [Puzzle, "Expansions", "The host mixes in Imploding, Streaking, Barking, Zombie and Good vs. Evil cards. Each one adds new tricks – hover a card to read exactly what it does."],
];

export default function HomeScreen() {
  const router = useRouter();
  const registry = useRegistry();
  const [modal, setModal] = useState(null);
  const connected = useGameStore((s) => s.connected);
  const go = (code) => router.push(`/room/${code}`);

  return (
    <main className="relative min-h-dvh overflow-x-hidden">
      <FloatingBits />
      <Toasts />
      <div className="relative z-10 mx-auto max-w-6xl px-4 pb-12 pt-4 sm:pb-16 sm:pt-5">
        <header className="flex items-center justify-between">
          <Logo />
          <Link href="/history" className="btn btn-ghost btn-sm whitespace-nowrap">Game history</Link>
        </header>

        <section className="grid items-center gap-4 py-4 sm:gap-6 sm:py-8 md:grid-cols-2 md:py-14">
          <div className="order-2 md:order-1">
            <p className="mb-2 inline-block rounded-full bg-bubble/20 px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-bubble sm:mb-3 sm:px-4 sm:text-sm">2–15 players · online · free</p>
            <h1 className="text-3xl font-black leading-[1.05] sm:text-6xl">
              Dodge the <span className="text-ember">kittens</span>.<br />Betray your <span className="text-sun">friends</span>.
            </h1>
            <p className="mt-3 max-w-lg text-base font-semibold text-white/75 sm:mt-4 sm:text-lg">A real-time party card game of luck, nerve and glorious sabotage. Private rooms, invite links, every expansion toggle and up to 15 players at one table.</p>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-7 sm:flex sm:flex-wrap sm:gap-3">
              <button className="btn btn-primary text-base sm:text-lg" onClick={() => setModal("create")}>Create room</button>
              <button className="btn btn-pink text-base sm:text-lg" onClick={() => setModal("join")}>Join room</button>
              <a className="btn btn-ghost col-span-2 text-base sm:col-span-1 sm:text-lg" href="#how-to-play">How to play</a>
            </div>
            <p className="mt-4 text-xs font-bold text-white/50">{connected ? "Connected to the game server" : "The free server may take ~30s to wake up on first use"}</p>
          </div>
          <div className="order-1 flex justify-center md:order-2">
            <div className="anim-float relative w-36 sm:w-64 md:w-[26rem]">
              <div className="absolute inset-4 -z-10 rounded-full bg-gradient-to-br from-bubble/40 to-ember/30 blur-2xl" />
              <BombCat className="w-full drop-shadow-[0_18px_0_rgba(0,0,0,.25)]" />
            </div>
          </div>
        </section>

        <section id="how-to-play" className="scroll-mt-6">
          <h2 className="mb-3 text-2xl font-black text-sun sm:mb-4 sm:text-3xl">How to play</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map(([Icon, title, text], i) => (
              <div key={title} className="panel anim-slideup p-3 sm:p-4" style={{ animationDelay: `${i * 70}ms` }}>
                <Icon className="h-9 w-9 text-sun" strokeWidth={1.75} />
                <h3 className="mt-1 text-lg font-black text-ember sm:text-xl">{title}</h3>
                <p className="mt-1 text-sm font-semibold leading-relaxed text-white/75">{text}</p>
              </div>
            ))}
          </div>
          <div className="panel mt-4 p-4 text-sm font-semibold leading-relaxed text-white/75">
            <b className="text-sun">Big tables:</b> the official game supports 2–5 players. For 6–15 players this app uses clearly-labelled <b>House Rules</b> (the card pool is multiplied and explosions are scaled) – a fun custom balance, not an official ruleset.
          </div>
        </section>
      </div>

      {modal === "create" && <Modal title="Create a room" wide onClose={() => setModal(null)}><CreateRoomForm onCreated={go} /></Modal>}
      {modal === "join" && <Modal title="Join a room" onClose={() => setModal(null)}><JoinForm showPublic onJoined={go} /></Modal>}
      {!registry && <span className="sr-only">loading registry</span>}
    </main>
  );
}
