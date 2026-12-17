"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mic, MicOff, Volume2, VolumeX, MessageCircle, Send, X } from "lucide-react";
import { useGameStore } from "../store/useGameStore";
import { attachVoice, micOn, micOff, setMicMuted, sendChat } from "../lib/voice";
import { Avatar } from "./Icons";

/** Mic + chat buttons for the lobby and the game table. Voice keeps running when moving from lobby to game. */
export default function RoomTools() {
  const spectator = useGameStore((s) => !!s.session?.spectator);
  const mic = useGameStore((s) => s.mic);
  const micMuted = useGameStore((s) => s.micMuted);
  const voiceCount = useGameStore((s) => s.voiceIds.length);
  const unread = useGameStore((s) => s.chatUnread);
  const chatOpen = useGameStore((s) => s.chatOpen);
  const setChatOpen = useGameStore((s) => s.setChatOpen);
  useEffect(() => { attachVoice(); }, []);
  if (spectator) return null;
  return (
    <>
      <button className={`btn btn-ghost btn-sm relative ${mic ? "!bg-mint/25" : ""}`} aria-label={mic ? "Leave voice chat" : "Join voice chat (open mic)"} title={mic ? "Leave voice chat" : "Join voice chat"}
        onClick={() => (mic ? micOff() : micOn())}>
        {mic ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4 opacity-70" />}
        {mic && voiceCount > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-mint px-1 text-[10px] font-black text-black">{voiceCount}</span>}
      </button>
      {mic && (
        <button className="btn btn-ghost btn-sm" aria-label={micMuted ? "Unmute" : "Mute"} onClick={() => setMicMuted(!micMuted)}>
          {micMuted ? <VolumeX className="h-4 w-4 text-red-300" /> : <Volume2 className="h-4 w-4" />}
        </button>
      )}
      <button className="btn btn-ghost btn-sm relative" aria-label="Chat" onClick={() => setChatOpen(!chatOpen)}>
        <MessageCircle className="h-4 w-4" />
        {unread > 0 && !chatOpen && <span className="absolute -right-1 -top-1 rounded-full bg-bubble px-1 text-[10px] font-black">{unread}</span>}
      </button>
      {chatOpen && <ChatDrawer />}
    </>
  );
}

function ChatDrawer() {
  const messages = useGameStore((s) => s.chat);
  const me = useGameStore((s) => s.session?.playerId);
  const setChatOpen = useGameStore((s) => s.setChatOpen);
  const [text, setText] = useState("");
  const listRef = useRef(null);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length]);
  const send = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    sendChat(t).catch((err) => useGameStore.getState().toast(err?.message || "Could not send.", "bad"));
  };
  return createPortal(
    <div className="anim-pop fixed right-2 top-14 z-[90] flex w-[min(320px,calc(100vw-1rem))] flex-col rounded-2xl border-4 border-[#2a1a0e] bg-[#1d1140]/95 p-2 shadow-2xl" style={{ height: "min(60dvh, 420px)" }}>
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="font-black text-sun">Chat</span>
        <button className="btn btn-ghost btn-sm" aria-label="Close chat" onClick={() => setChatOpen(false)}><X className="h-4 w-4" /></button>
      </div>
      <div ref={listRef} className="flex-1 space-y-1.5 overflow-y-auto px-1 text-sm">
        {messages.length === 0 && <p className="py-6 text-center text-xs text-white/50">No messages yet. Say hi!</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex items-start gap-1.5 ${m.playerId === me ? "flex-row-reverse" : ""}`}>
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#fdf6e3] text-[#2a1a0e]"><Avatar id={m.avatar} className="h-3.5 w-3.5" /></span>
            <div className={`min-w-0 max-w-[80%] rounded-xl px-2 py-1 ${m.playerId === me ? "bg-sun text-black" : "bg-white/10"}`}>
              <div className="text-[10px] font-black opacity-70">{m.name}</div>
              <div className="break-words leading-snug">{m.text}</div>
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="mt-2 flex gap-1.5">
        <input className="input !py-1.5 text-sm" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Message…" aria-label="Chat message" />
        <button className="btn btn-primary btn-sm" aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>,
    document.body
  );
}
