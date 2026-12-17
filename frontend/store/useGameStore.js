"use client";
import { create } from "zustand";

let toastId = 1;
let fxId = 1;

export const useGameStore = create((set, get) => ({
  registry: null,
  connected: false,
  session: null, // { playerId, roomCode }
  room: null,
  game: null,
  skew: 0, // serverNow - Date.now()
  toasts: [],
  fx: [],
  emotes: {},
  notice: null, // private reveal / peek notice
  drawn: null, // last card drawn by me (for flip animation)
  kicked: false,
  muted: false,

  setRegistry: (registry) => set({ registry }),
  setConnected: (connected) => set({ connected }),
  setSession: (session) => set({ session }),
  setRoom: (room) => set({ room }),
  setGame: (game) => set({ game, skew: game ? game.serverNow - Date.now() : get().skew }),
  setMuted: (muted) => set({ muted }),
  setKicked: (kicked) => set({ kicked }),
  setNotice: (notice) => set({ notice }),
  setDrawn: (drawn) => set({ drawn }),
  resetRoom: () => set({ room: null, game: null, session: null, notice: null, drawn: null }),

  toast: (text, kind = "info") => {
    const id = toastId++;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, text, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === "error" ? 5000 : 3200);
  },
  flies: [],
  addFly: (f) => {
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ flies: [...s.flies.slice(-14), { ...f, id }] }));
    setTimeout(() => set((s) => ({ flies: s.flies.filter((x) => x.id !== id) })), (f.delay || 0) + f.ms + 150);
  },
  theme: typeof window !== "undefined" ? localStorage.getItem("ek_theme") || "kitchen" : "kitchen",
  setTheme: (t) => { try { localStorage.setItem("ek_theme", t); } catch {} set({ theme: t }); },
  alert: null,
  mic: false,
  micMuted: false,
  voiceIds: [],
  speaking: {},
  chat: [],
  chatUnread: 0,
  chatOpen: false,
  setMic: (v) => set({ mic: v }),
  setMicMuted: (v) => set({ micMuted: v }),
  setVoiceIds: (ids) => set({ voiceIds: ids }),
  setSpeaking: (id, v) => set((s) => (!!s.speaking[id] === v ? {} : { speaking: { ...s.speaking, [id]: v } })),
  addChat: (m) => set((s) => ({ chat: [...s.chat.slice(-149), m], chatUnread: s.chatOpen ? 0 : s.chatUnread + 1 })),
  setChatOpen: (v) => set({ chatOpen: v, chatUnread: 0 }),
  clearChat: () => set({ chat: [], chatUnread: 0 }),
  removeVotes: {},
  setRemoveVote: (id, v) => set((s) => ({ removeVotes: { ...s.removeVotes, [id]: v } })),
  showAlert: (a, ms = 3800) => {
    const at = Date.now();
    set({ alert: { ...a, at } });
    setTimeout(() => set((s) => (s.alert?.at === at ? { alert: null } : {})), ms);
  },
  showEmote: (pid, text) => {
    const at = Date.now();
    set((s) => ({ emotes: { ...s.emotes, [pid]: { text, at } } }));
    setTimeout(() => set((s) => (s.emotes[pid]?.at === at ? { emotes: { ...s.emotes, [pid]: null } } : {})), 2600);
  },
  addFx: (type, data = {}, ms = 2200) => {
    const id = fxId++;
    set((s) => ({ fx: [...s.fx, { id, type, ...data }] }));
    setTimeout(() => set((s) => ({ fx: s.fx.filter((f) => f.id !== id) })), ms);
  },
}));
