"use client";
import { io } from "socket.io-client";
import { BACKEND_URL } from "./config";
import { useGameStore } from "../store/useGameStore";
import { clearSession, loadSession, saveSession } from "./session";
import { flyPlayed, flySeatToSeat, flyDraw } from "./fly";
import { sfx } from "./sound";

let socket = null;
let wired = false;

const st = () => useGameStore.getState();
const cardName = (t) => st().registry?.cards?.[t]?.name || t;

export function getSocket() {
  if (!socket) {
    socket = io(BACKEND_URL || undefined, {
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 6000,
      timeout: 20000, // Render free instances need time to wake up
    });
    wire(socket);
  }
  return socket;
}

export function ensureConnected() {
  const s = getSocket();
  if (s.connected) return Promise.resolve(s);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { s.off("connect", ok); reject(new Error("Server is waking up… please try again in a few seconds.")); }, 45000);
    const ok = () => { clearTimeout(t); resolve(s); };
    s.once("connect", ok);
    s.connect();
  });
}

/** emit with ack + timeout. Rejects with Error(message) when the server answers {ok:false}. */
export async function request(event, payload = {}) {
  const s = await ensureConnected();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The server did not respond.")), 15000);
    s.emit(event, payload, (res) => {
      clearTimeout(t);
      if (res && res.ok) resolve(res);
      else { const e = new Error((res && res.error) || "Request failed"); e.code = res && res.code; reject(e); }
    });
  });
}

const uid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
/** In-game action with an action id for server-side de-duplication. */
export function gameAction(event, payload = {}) {
  return request(event, { ...payload, actionId: uid() }).catch((e) => { st().toast(e.message, "error"); sfx.error(); });
}

export async function createRoom(payload) {
  const res = await request("create_room", payload);
  saveSession(res.roomCode, { token: res.token, playerId: res.playerId });
  st().setSession({ playerId: res.playerId, roomCode: res.roomCode });
  st().setRoom(res.room);
  return res;
}
export async function joinRoom(payload) {
  const res = await request("join_room", payload);
  saveSession(res.roomCode, { token: res.token, playerId: res.playerId });
  st().setSession({ playerId: res.playerId, roomCode: res.roomCode });
  st().setRoom(res.room);
  return res;
}
export async function reconnectSaved(code) {
  const saved = loadSession(code);
  if (!saved) return false;
  try {
    const res = await request("reconnect_player", { roomCode: code, token: saved.token });
    st().setSession({ playerId: res.playerId, roomCode: res.roomCode });
    st().setRoom(res.room);
    if (res.game) st().setGame(res.game);
    return true;
  } catch (e) {
    if (["INVALID_SESSION", "ROOM_NOT_FOUND"].includes(e.code)) clearSession(code);
    return false;
  }
}
/** Watch a running game without a seat (public information only). */
export async function watchRoom({ roomCode, password }) {
  const res = await request("watch_room", { roomCode, password });
  st().setSession({ playerId: "spectator", roomCode: res.roomCode, spectator: true, password });
  st().setRoom(res.room);
  st().setGame(res.game);
  return res;
}
export async function leaveRoom() {
  if (st().session?.spectator) { st().resetRoom(); try { getSocket().disconnect(); } catch {} return; }
  st().clearChat?.();
  import("./voice").then((v) => v.micOff()).catch(() => {});
  const code = st().session?.roomCode;
  try { await request("leave_room"); } catch {}
  if (code) clearSession(code);
  st().resetRoom();
}

function wire(s) {
  if (wired) return;
  wired = true;
  s.on("connect", async () => {
    st().setConnected(true);
    // automatic resume after a network drop / free-tier sleep
    const sess = st().session;
    if (sess && sess.spectator) { await watchRoom({ roomCode: sess.roomCode, password: sess.password }).catch(() => {}); return; }
    if (sess) {
      const ok = await reconnectSaved(sess.roomCode);
      if (!ok) { st().toast("Your seat could not be restored.", "error"); }
    }
  });
  s.on("disconnect", () => st().setConnected(false));
  s.on("connect_error", () => st().setConnected(false));

  s.on("room_updated", (room) => {
    if (st().session && st().session.roomCode === room.code) {
      st().setRoom(room);
      if (room.status === "waiting" && st().game) st().setGame(null);
    }
  });
  s.on("game_state_updated", (g) => {
    const prev = st().game;
    st().setGame(g);
    const me = st().session?.playerId;
    // someone drew a card: deck → their seat
    if (prev && g.status === "active" && prev.deckCount - g.deckCount === 1) {
      for (const p of g.players) { const o = prev.players.find((x) => x.id === p.id); if (o && p.handCount - o.handCount === 1) flyDraw(p.id); }
    }
    if (g.turn && me && g.turn.playerId === me && (!prev || prev.turn?.playerId !== me) && g.status === "active") sfx.turn();
    if (prev && prev.window == null && g.window) sfx.nope();
  });
  s.on("player_joined", (d) => st().toast(`${d.nickname} joined`, "info"));
  s.on("player_left", (d) => { if (!d.temporary) st().toast(`${d.nickname} left`, "info"); });
  s.on("host_changed", (d) => st().toast(`${d.nickname} is now the host`, "info"));
  s.on("kicked", () => { const c = st().session?.roomCode; if (c) clearSession(c); st().resetRoom(); st().setKicked(true); });
  s.on("error_message", (e) => { if (e && e.message) { st().toast(e.message, "error"); sfx.error(); } });

  s.on("game_started", () => { st().toast("The game begins!", "good"); sfx.turn(); });
  s.on("turn_changed", () => {});
  s.on("card_played", (d) => {
    sfx.play(); setTimeout(() => sfx.card(d.asCard || d.cards?.[0]), 90);
    flyPlayed(d);
    const p = st().game?.players?.find((x) => x.id === d.playerId);
    const names = (d.cards || []).map((c) => cardName(c)).join(" + ");
    const as = d.asCard ? ` as ${cardName(d.asCard)}` : "";
    const g = st().game, me = st().session?.playerId;
    const tgt = d.targetId ? g?.players?.find((x) => x.id === d.targetId) : null;
    st().addFx("played", { who: p?.name || "Someone", text: `${names}${as}`, card: d.asCard || d.cards?.[0], to: tgt && tgt.id !== d.playerId ? (tgt.id === me ? "YOU" : tgt.name) : null }, 2400);
    if (d.targetId && d.targetId === me && d.playerId !== me) {
      const k = d.asCard || d.cards?.[0];
      const what = (d.cards?.length || 0) > 1 ? ["is STEALING from you!", "steal"] : k === "favor" ? ["wants a FAVOR from you!", "favor"] : k === "targeted_attack" ? ["is ATTACKING you!", "attack"] : [`played ${cardName(k)} on you!`, "other"];
      st().showAlert({ who: p?.name || "Someone", fromId: d.playerId, text: what[0], kind: what[1] });
      sfx.alert(); try { navigator.vibrate?.([220, 90, 220]); } catch {}
    }
  });
  s.on("remove_vote", (d) => { st().setRemoveVote(d.targetId, { votes: d.votes, need: d.need }); });
  s.on("card_stolen", (d) => flySeatToSeat(d.from, d.to));
  s.on("emote", (d) => { if (d && d.playerId && d.emote) { st().showEmote(d.playerId, d.emote); sfx.emote(); } });
  s.on("deck_shuffled", () => { st().addFx("shuffle", {}, 1400); sfx.shuffle?.(); });
  s.on("card_lost", (d) => {
    const g = st().game; const who = g?.players?.find((p) => p.id === d.to)?.name || "Someone";
    const name = st().registry?.cards?.[d.card?.type]?.name || "a card";
    st().toast(`${who} picked your ${name}!`, "bad"); sfx.steal();
  });
  s.on("action_noped", () => { st().addFx("noped", {}, 1500); sfx.nope(); });
  s.on("card_drawn", (d) => {
    if (d.card) { st().setDrawn({ type: d.card.type, at: Date.now(), stolen: !!d.stolenFrom }); sfx.draw(); setTimeout(() => { const x = st().drawn; if (x && Date.now() - x.at > 2000) st().setDrawn(null); }, 2300); }
  });
  s.on("explosion_triggered", (d) => {
    const p = st().game?.players?.find((x) => x.id === d.playerId);
    st().addFx("boom", { who: p?.name, kind: d.kind }, 2400);
    if (String(d.kind || "").includes("implod")) sfx.implode(); else sfx.boom();
  });
  s.on("defuse_used", (d) => {
    const p = st().game?.players?.find((x) => x.id === d.playerId);
    st().addFx("defuse", { who: p?.name }, 2200);
    sfx.defuse();
  });
  s.on("player_eliminated", (d) => { st().addFx("eliminated", { who: d.name }, 2600); st().toast(`${d.name} exploded!`, "bad"); if (d.playerId && d.playerId === st().session?.playerId) setTimeout(sfx.lose, 1200); });
  s.on("player_revived", (d) => { const p = st().game?.players?.find((x) => x.id === d.playerId); st().toast(`${p?.name || "A player"} is back from the dead!`, "good"); });
  s.on("player_won", (d) => { st().addFx("win", { who: d.name }, 6000); sfx.win(); });
  s.on("future_seen", (d) => {
    if (d.kind === "shared") st().setNotice({ title: "Shared future", cards: d.cards });
  });
  s.on("future_revealed", (d) => st().setNotice({ title: "The future is revealed to everyone!", cards: d.cards }));
  s.on("private_reveal", (d) => {
    if (d.kind === "armageddon") st().setNotice({ title: `Armageddon! You hold ${cardName(d.actorGets)} – they hold ${cardName(d.targetGets)}`, cards: [{ type: d.actorGets }] });
    else st().setNotice({ title: d.kind === "bottom" ? "The bottom card" : "Card you drew", cards: [d.card] });
  });
  s.on("clairvoyance_reveal", (d) => st().toast(`The kitten was hidden ${d.position === 0 ? "on TOP" : d.position >= d.deckSize - 1 ? "at the BOTTOM" : `${d.position} cards from the top`} (deck: ${d.deckSize})`, "good"));
}

export function currentSavedSession(code) { return loadSession(code); }
