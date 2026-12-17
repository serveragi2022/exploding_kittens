"use client";
// Open-mic voice chat. Peer-to-peer WebRTC (a small mesh, up to 8 people). The server only relays the handshake.
import { getSocket, request } from "./socket";
import { useGameStore } from "../store/useGameStore";

const ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];
const st = () => useGameStore.getState();
let stream = null;
const pcs = new Map();     // peerId -> RTCPeerConnection
const audios = new Map();  // peerId -> <audio>
const meters = new Map();  // peerId -> { analyser, data }
let audioCtx = null, meterTimer = null;

const emitSignal = (to, data) => request("voice_signal", { to, data }).catch(() => {});

function getMeterCtx() {
  if (!audioCtx) { const A = window.AudioContext || window.webkitAudioContext; if (A) audioCtx = new A(); }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}
function addMeter(id, s) {
  const ctx = getMeterCtx(); if (!ctx) return;
  const an = ctx.createAnalyser(); an.fftSize = 512;
  ctx.createMediaStreamSource(s).connect(an);
  meters.set(id, { analyser: an, data: new Uint8Array(an.fftSize) });
  if (!meterTimer) meterTimer = setInterval(checkSpeaking, 150);
}
function checkSpeaking() {
  for (const [id, m] of meters) {
    m.analyser.getByteTimeDomainData(m.data);
    let sum = 0; for (let i = 0; i < m.data.length; i++) { const v = (m.data[i] - 128) / 128; sum += v * v; }
    st().setSpeaking(id, Math.sqrt(sum / m.data.length) > 0.04);
  }
}
function stopMeters() { clearInterval(meterTimer); meterTimer = null; meters.clear(); const me = st().session?.playerId; for (const id of Object.keys(st().speaking)) st().setSpeaking(id, false); return me; }

function playRemote(id, s) {
  let a = audios.get(id);
  if (!a) { a = document.createElement("audio"); a.autoplay = true; a.playsInline = true; a.style.display = "none"; document.body.appendChild(a); audios.set(id, a); }
  a.srcObject = s;
  a.play().catch(() => {}); // iOS may need the next tap; the mic button press already counts as one
  addMeter(id, s);
}

function hangup(id) {
  const pc = pcs.get(id); if (pc) { pc.onicecandidate = null; pc.ontrack = null; pc.close(); pcs.delete(id); }
  const a = audios.get(id); if (a) { a.srcObject = null; a.remove(); audios.delete(id); }
  meters.delete(id); st().setSpeaking(id, false);
}

function makePc(id) {
  if (pcs.has(id)) return pcs.get(id);
  const pc = new RTCPeerConnection({ iceServers: ICE });
  pcs.set(id, pc);
  stream && stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => { if (e.candidate) emitSignal(id, { candidate: e.candidate }); };
  pc.ontrack = (e) => playRemote(id, e.streams[0]);
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed" || pc.connectionState === "closed") hangup(id); };
  return pc;
}
async function offerTo(id) {
  const pc = makePc(id);
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  emitSignal(id, { sdp: pc.localDescription });
}
async function onSignal(from, data) {
  if (!stream) return; // we are not on the mic, so we do not answer
  const pc = makePc(from);
  try {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === "offer") {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        emitSignal(from, { sdp: pc.localDescription });
      }
    } else if (data.candidate) await pc.addIceCandidate(data.candidate);
  } catch {}
}

/** Wire the socket events once. Safe to call from every screen. */
export function attachVoice() {
  const s = getSocket();
  if (!s || s._voiceWired) return;
  s._voiceWired = true;
  s.on("voice_peers", async ({ peers }) => { for (const id of peers) await offerTo(id); });
  s.on("voice_signal", ({ from, data }) => onSignal(from, data));
  s.on("voice_roster", ({ ids }) => {
    st().setVoiceIds(ids);
    for (const id of [...pcs.keys()]) if (!ids.includes(id)) hangup(id);
  });
  s.on("chat_message", (m) => st().addChat(m));
}

/** Turn the mic on: asks for permission, then joins the room's voice. */
export async function micOn() {
  if (stream) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    st().toast("Allow microphone access in your browser to talk.", "bad");
    return;
  }
  getMeterCtx();
  addMeter(st().session?.playerId, stream);
  st().setMic(true); st().setMicMuted(false);
  try { await request("voice_join"); }
  catch (e) { micOff(); st().toast(e?.message || "Could not join voice.", "bad"); }
}

export async function micOff() {
  if (!stream && !st().mic) return;
  for (const id of [...pcs.keys()]) hangup(id);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  stopMeters();
  st().setMic(false); st().setMicMuted(false);
  request("voice_leave").catch(() => {});
}

export function setMicMuted(v) {
  if (stream) stream.getAudioTracks().forEach((t) => { t.enabled = !v; });
  st().setMicMuted(v);
}

export function sendChat(text) {
  return request("chat", { text: String(text || "") });
}
