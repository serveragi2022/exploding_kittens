'use strict';
/**
 * RoomManager – owns rooms, players, sessions and running games.
 *  - Memory is a write-through CACHE; PostgreSQL is the durable store (recoverAll()/getRoom()).
 *  - Game logic lives exclusively in game/engine.js (server authoritative).
 */
const crypto = require('crypto');
const engine = require('../game/engine');
const botBrain = require('../game/bot');
const { NAMES } = botBrain;
const { buildDeckPlan, normalizeSettings, MIN_PLAYERS, MAX_PLAYERS } = require('../game/deck');
const {
  AppError, AVATARS, generateCode, normalizeCode, cleanText, newToken, hashToken, tokenMatches, hashPassword, checkPassword,
} = require('../utils/security');

const { Room } = require('../models/room');

const ACTION_TYPES = new Set(['play_card', 'draw_card', 'use_defuse', 'insert_explosion', 'choose_target', 'choose_card', 'nope_action', 'arrange_hand']);

class RoomManager {
  constructor({ repo, config, now = () => Date.now() }) {
    this.repo = repo; this.config = config; this.now = now;
    this.rooms = new Map();
    this.io = null;
    this.pending = new Map(); // code -> Promise (de-dup concurrent DB loads)
  }
  bindIo(io) { this.io = io; }

  // ------------------------------------------------------------------ lookup / hydration
  async getRoom(codeRaw) {
    const code = normalizeCode(codeRaw);
    if (code.length !== 6) return null;
    if (this.rooms.has(code)) return this.rooms.get(code);
    if (!this.repo.enabled()) return null;
    if (this.pending.has(code)) return this.pending.get(code);
    const p = (async () => {
      const row = await this.repo.loadRoomByCode(code);
      if (!row) return null;
      const room = this.hydrate(row);
      this.rooms.set(code, room);
      this.afterRecover(room);
      return room;
    })().finally(() => this.pending.delete(code));
    this.pending.set(code, p);
    return p;
  }

  hydrate({ room: r, players, engineState }) {
    const cfg = r.settings || {};
    const room = new Room({
      id: r.id, code: r.room_code, name: r.room_name, maxPlayers: r.max_players, status: r.status,
      isPublic: cfg.isPublic, passwordHash: cfg.passwordHash, settings: normalizeSettings(cfg.game), hostId: r.host_player_id,
      createdAt: new Date(r.created_at).getTime(),
    });
    for (const p of players) {
      room.players.set(p.id, {
        id: p.id, nickname: p.nickname, avatar: p.avatar, tokenHash: p.session_token_hash, isHost: p.is_host, isReady: p.is_ready,
        isBot: String(p.session_token_hash).startsWith('bot'), botLevel: String(p.session_token_hash).split(':')[1] || 'normal',
        connected: String(p.session_token_hash).startsWith('bot'), disconnectedAt: String(p.session_token_hash).startsWith('bot') ? null : this.now(), joinedAt: new Date(p.joined_at).getTime(), sockets: new Set(),
      });
    }
    if (engineState && (room.status === 'playing' || room.status === 'ended')) {
      room.game = engine.restore(engineState);
      const t = this.now();
      for (const id of room.game.order) engine.setConnected(room.game, id, !!(room.players.get(id) && room.players.get(id).isBot), t);
      room.game.clock = t;
      if (room.game.status === 'active') room.status = 'playing';
    } else if (room.status === 'playing') {
      room.status = 'waiting';
    }
    if (!room.players.has(room.hostId)) this.assignHost(room, false);
    return room;
  }

  afterRecover(room) {
    this.scheduleTick(room);
    this.scheduleIdle(room);
    for (const p of room.players.values()) if (room.status === 'waiting') this.scheduleLobbyRemoval(room, p);
  }

  async recoverAll() {
    const rows = await this.repo.loadRecoverable();
    let n = 0;
    for (const row of rows) {
      const code = row.room.room_code;
      if (this.rooms.has(code)) continue;
      const room = this.hydrate(row);
      this.rooms.set(code, room);
      this.afterRecover(room);
      n++;
    }
    return n;
  }

  // ------------------------------------------------------------------ views
  playerList(room) {
    return [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt).map((p) => ({
      id: p.id, nickname: p.nickname, avatar: p.avatar, isHost: p.id === room.hostId, isReady: p.isReady, connected: p.connected, isBot: !!p.isBot, botLevel: p.isBot ? (p.botLevel || 'normal') : undefined,
    }));
  }
  deckPreview(room) {
    const n = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, room.players.size));
    if (room.settings.deckMode === 'random_mix') {
      return { ok: true, errors: [], warnings: ['Random Expansion Mix: expansions are rolled when the game starts.'], summary: null };
    }
    const plan = buildDeckPlan(room.settings, n, () => 0.5);
    return { ok: plan.ok, errors: plan.errors, warnings: plan.warnings, summary: plan.summary };
  }
  roomView(room) {
    return {
      code: room.code, name: room.name, maxPlayers: room.maxPlayers, isPublic: room.isPublic, hasPassword: !!room.passwordHash,
      status: room.status, hostId: room.hostId, settings: room.settings, players: this.playerList(room),
      deck: this.deckPreview(room), locked: room.status !== 'waiting',
    };
  }
  publicRooms() {
    return [...this.rooms.values()].filter((r) => r.isPublic && r.status === 'waiting').slice(0, 50).map((r) => ({
      code: r.code, name: r.name, players: r.players.size, maxPlayers: r.maxPlayers, hasPassword: !!r.passwordHash,
      expansions: Object.keys(r.settings.editions).filter((k) => r.settings.editions[k]),
    }));
  }
  async roomInfo(codeRaw) {
    const room = await this.getRoom(codeRaw);
    if (!room) return null;
    return { code: room.code, name: room.name, status: room.status, players: room.players.size, maxPlayers: room.maxPlayers, hasPassword: !!room.passwordHash };
  }
  get stats() { return { rooms: this.rooms.size, players: [...this.rooms.values()].reduce((a, r) => a + r.players.size, 0) }; }

  // ------------------------------------------------------------------ emit helpers
  emitRoom(room, name, data) { if (this.io) this.io.to('room:' + room.code).emit(name, data); }
  emitPlayer(id, name, data) { if (this.io) this.io.to('p:' + id).emit(name, data); }
  broadcastRoom(room, extra) {
    const v = this.roomView(room);
    this.emitRoom(room, 'room_updated', v);
    return v;
  }
  broadcastGame(room) {
    if (!room.game || !this.io) return;
    this.io.to('spec:' + room.code).emit('game_state_updated', engine.viewFor(room.game, null)); // spectators see the public table
    for (const p of room.players.values()) {
      if (p.connected) this.emitPlayer(p.id, 'game_state_updated', engine.viewFor(room.game, p.id));
    }
  }
  flushOutbox(room) {
    if (!room.game) return;
    for (const ev of engine.drainOutbox(room.game)) {
      const data = { ...ev.data, gameId: room.game.id };
      if (ev.to) this.emitPlayer(ev.to, ev.name, data);
      else this.emitRoom(room, ev.name, data);
    }
  }
  touch(room) { room.lastActivity = this.now(); this.scheduleIdle(room); }

  // ------------------------------------------------------------------ create / join
  validateIdentity({ nickname, avatar }) {
    const nick = cleanText(nickname, 20);
    if (nick.length < 1) throw new AppError('BAD_NICKNAME', 'Please enter a nickname.');
    const av = AVATARS.includes(avatar) ? avatar : null;
    return { nick, av };
  }

  async createRoom(input) {
    const { nick, av } = this.validateIdentity(input);
    const maxPlayers = Math.floor(Number(input.maxPlayers));
    if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) throw new AppError('BAD_SETTINGS', `Max players must be ${MIN_PLAYERS}–${MAX_PLAYERS}.`);
    const name = cleanText(input.roomName, 40) || `${nick}'s room`;
    const password = typeof input.password === 'string' ? input.password.slice(0, 40) : '';
    let code = null;
    for (let i = 0; i < 15; i++) {
      const c = generateCode();
      if (!this.rooms.has(c) && !(await this.repo.roomCodeExists(c))) { code = c; break; }
    }
    if (!code) throw new AppError('SERVER_BUSY', 'Could not allocate a room code, try again.');
    const settings = normalizeSettings(input.settings);
    const room = new Room({
      id: crypto.randomUUID(), code, name, maxPlayers, isPublic: input.isPublic === true,
      passwordHash: password ? hashPassword(password) : null, settings,
    });
    const token = newToken();
    const host = {
      id: crypto.randomUUID(), nickname: nick, avatar: av || AVATARS[0], tokenHash: hashToken(token), isHost: true, isReady: true,
      connected: true, disconnectedAt: null, joinedAt: this.now(), sockets: new Set(),
    };
    room.hostId = host.id;
    room.players.set(host.id, host);
    await this.repo.insertRoomWithHost(room, host);
    this.rooms.set(code, room);
    this.touch(room);
    return { room, player: host, token };
  }

  async joinRoom(input) {
    const { nick, av } = this.validateIdentity(input);
    const room = await this.getRoom(input.roomCode);
    if (!room) throw new AppError('ROOM_NOT_FOUND', 'Room not found. Check the code and try again.');
    if (room.status !== 'waiting') throw new AppError('GAME_STARTED', 'This game has already started.');
    if (room.passwordHash && !checkPassword(input.password, room.passwordHash)) throw new AppError('BAD_PASSWORD', 'Invalid room password.');
    if ([...room.players.values()].some((p) => p.nickname.toLowerCase() === nick.toLowerCase())) throw new AppError('NICKNAME_TAKEN', 'That nickname is already used in this room.');
    // synchronous capacity check + reservation => safe against simultaneous joins in this process
    if (room.players.size >= room.maxPlayers) throw new AppError('ROOM_FULL', `Room is full (${room.maxPlayers}/${room.maxPlayers}).`);
    const used = new Set([...room.players.values()].map((p) => p.avatar));
    const avatar = av || AVATARS.find((a) => !used.has(a)) || AVATARS[0];
    const token = newToken();
    const player = {
      id: crypto.randomUUID(), nickname: nick, avatar, tokenHash: hashToken(token), isHost: false, isReady: false,
      connected: true, disconnectedAt: null, joinedAt: this.now(), sockets: new Set(),
    };
    room.players.set(player.id, player);
    try {
      await this.repo.insertPlayerLocked(room, player);
    } catch (e) {
      room.players.delete(player.id);
      if (e.code === 'ROOM_FULL') throw new AppError('ROOM_FULL', 'Room is full.');
      throw e;
    }
    this.touch(room);
    return { room, player, token };
  }

  attachSocket(room, player, socket) {
    player.sockets.add(socket.id);
    socket.data.playerId = player.id;
    socket.data.roomCode = room.code;
    socket.join('room:' + room.code);
    socket.join('p:' + player.id);
    this.markConnected(room, player);
  }

  markConnected(room, player) {
    if (room.votes) room.votes.delete(player.id);
    const was = player.connected;
    player.connected = true; player.disconnectedAt = null;
    clearTimeout(room.timers.lobby.get(player.id)); room.timers.lobby.delete(player.id);
    if (player.id === room.hostId) { clearTimeout(room.timers.host); room.timers.host = null; }
    if (room.game) engine.setConnected(room.game, player.id, true, this.now());
    if (!was) this.repo.updatePlayer(player.id, { connected: true }).catch(() => {});
    this.touch(room);
    if (!was) {
      this.broadcastRoom(room);
      if (room.game) { this.broadcastGame(room); this.scheduleTick(room); }
    }
  }

  async reconnect({ roomCode, token }, socket) {
    const room = await this.getRoom(roomCode);
    if (!room) throw new AppError('ROOM_NOT_FOUND', 'Room no longer exists.');
    const player = [...room.players.values()].find((p) => tokenMatches(token, p.tokenHash));
    if (!player) throw new AppError('INVALID_SESSION', 'Your session is no longer valid for this room.');
    this.attachSocket(room, player, socket);
    this.emitPlayer(player.id, 'room_updated', this.roomView(room));
    if (room.game) this.emitPlayer(player.id, 'game_state_updated', engine.viewFor(room.game, player.id));
    return { room, player };
  }

  // ------------------------------------------------------------------ disconnect handling
  onSocketClosed(socket) {
    const { playerId, roomCode } = socket.data || {};
    if (!playerId) return;
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    player.sockets.delete(socket.id);
    if (player.sockets.size === 0) this.markDisconnected(room, player);
  }

  // ------------------------------------------------------------------ chat & voice
  sendChat(room, playerId, d) {
    const p = this.requirePlayer(room, playerId);
    const text = String((d && d.text) || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
    if (!text) throw new AppError('BAD_PAYLOAD', 'Type a message first.');
    room.chatHits = room.chatHits || new Map();
    const now = this.now();
    const recent = (room.chatHits.get(playerId) || []).filter((t) => now - t < 10000);
    if (recent.length >= 6) throw new AppError('RATE_LIMIT', 'Slow down a little!');
    recent.push(now); room.chatHits.set(playerId, recent);
    this.emitRoom(room, 'chat_message', { id: crypto.randomUUID(), playerId, name: p.nickname, avatar: p.avatar, text, at: now });
  }

  /** Open-mic voice: members join, the server only relays WebRTC handshake messages between them. */
  voiceJoin(room, playerId) {
    this.requirePlayer(room, playerId);
    room.voice = room.voice || new Set();
    if (room.voice.has(playerId)) return;
    if (room.voice.size >= 8) throw new AppError('ROOM_FULL', 'Voice chat is full (8 people at most).');
    const peers = [...room.voice];
    room.voice.add(playerId);
    this.emitPlayer(playerId, 'voice_peers', { peers }); // the newcomer calls each existing member
    this.emitRoom(room, 'voice_roster', { ids: [...room.voice] });
  }
  voiceLeave(room, playerId) {
    if (!room.voice || !room.voice.delete(playerId)) return;
    this.emitRoom(room, 'voice_roster', { ids: [...room.voice] });
  }
  voiceSignal(room, playerId, d) {
    if (!room.voice || !room.voice.has(playerId)) throw new AppError('ILLEGAL', 'Turn on the mic first.');
    const to = String((d && d.to) || '');
    if (!room.voice.has(to) || !d.data || typeof d.data !== 'object') return;
    if (JSON.stringify(d.data).length > 20000) throw new AppError('BAD_PAYLOAD', 'Signal too large.');
    this.emitPlayer(to, 'voice_signal', { from: playerId, data: d.data });
  }

  markDisconnected(room, player) {
    if (room.voice && room.voice.delete(player.id)) this.emitRoom(room, 'voice_roster', { ids: [...room.voice] });
    if (!player.connected) return;
    player.connected = false; player.disconnectedAt = this.now();
    this.repo.updatePlayer(player.id, { connected: false }).catch(() => {});
    if (room.game) engine.setConnected(room.game, player.id, false, this.now());
    this.emitRoom(room, 'player_left', { playerId: player.id, nickname: player.nickname, temporary: true });
    this.broadcastRoom(room);
    if (room.game) { this.broadcastGame(room); this.scheduleTick(room); }
    if (player.id === room.hostId) {
      clearTimeout(room.timers.host);
      room.timers.host = setTimeout(() => {
        const p = room.players.get(player.id);
        if (p && !p.connected && room.hostId === p.id) this.assignHost(room, true);
      }, this.config.HOST_GRACE_MS);
      room.timers.host.unref && room.timers.host.unref();
    }
    if (room.status === 'waiting') this.scheduleLobbyRemoval(room, player);
    this.scheduleIdle(room);
  }

  scheduleLobbyRemoval(room, player) {
    if (player.connected) return;
    clearTimeout(room.timers.lobby.get(player.id));
    const t = setTimeout(() => {
      const p = room.players.get(player.id);
      if (p && !p.connected && room.status === 'waiting') this.removePlayer(room, p, 'timeout').catch(() => {});
    }, this.config.LOBBY_REMOVE_MS);
    t.unref && t.unref();
    room.timers.lobby.set(player.id, t);
  }

  assignHost(room, announce) {
    const list = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const next = list.find((p) => p.connected && p.id !== room.hostId) || list.find((p) => p.id !== room.hostId) || list[0];
    if (!next) return;
    const old = room.players.get(room.hostId);
    if (old) { old.isHost = false; this.repo.updatePlayer(old.id, { isHost: false }).catch(() => {}); }
    room.hostId = next.id; next.isHost = true; next.isReady = true;
    this.repo.updatePlayer(next.id, { isHost: true, isReady: true }).catch(() => {});
    this.repo.updateRoom(room).catch(() => {});
    if (announce) {
      this.emitRoom(room, 'host_changed', { hostId: next.id, nickname: next.nickname });
      this.broadcastRoom(room);
    }
  }

  scheduleIdle(room) {
    clearTimeout(room.timers.idle);
    room.timers.idle = setTimeout(() => {
      const anyone = [...room.players.values()].some((p) => p.connected);
      if (!anyone) this.unload(room);
      else this.scheduleIdle(room);
    }, this.config.ROOM_IDLE_UNLOAD_MS);
    room.timers.idle.unref && room.timers.idle.unref();
  }

  /** Free memory; state stays in PostgreSQL and is reloaded on demand. */
  async unload(room) {
    await this.flush(room);
    clearTimeout(room.timers.tick); clearTimeout(room.timers.host); clearTimeout(room.timers.idle); clearTimeout(room.timers.persist);
    for (const t of room.timers.lobby.values()) clearTimeout(t);
    if (!this.repo.enabled()) return; // memory-only mode: keep the room
    this.rooms.delete(room.code);
  }

  // ------------------------------------------------------------------ lobby actions
  requireRoom(codeOrSocket) {
    const code = codeOrSocket.data ? codeOrSocket.data.roomCode : codeOrSocket;
    const room = this.rooms.get(code);
    if (!room) throw new AppError('ROOM_NOT_FOUND', 'Room not found.');
    return room;
  }
  requirePlayer(room, id) {
    const p = room.players.get(id);
    if (!p) throw new AppError('NOT_IN_ROOM', 'You are not in this room.');
    return p;
  }
  requireHost(room, id) {
    if (room.hostId !== id) throw new AppError('NOT_HOST', 'Only the host can do that.');
  }
  requireLobby(room) {
    if (room.status !== 'waiting') throw new AppError('LOCKED', 'Settings are locked once the game has started.');
  }

  async removePlayer(room, player, reason) {
    clearTimeout(room.timers.lobby.get(player.id)); room.timers.lobby.delete(player.id);
    if (room.status === 'playing' && room.game && room.game.status === 'active') {
      // leaving mid-game == forfeit; keep the seat record for history
      engine.forfeit(room.game, player.id, this.now());
      player.sockets.clear(); player.connected = false;
      this.emitRoom(room, 'player_left', { playerId: player.id, nickname: player.nickname, reason });
      this.afterGameChange(room);
      this.broadcastRoom(room);
      return;
    }
    room.players.delete(player.id);
    await this.repo.deletePlayer(player.id).catch(() => {});
    this.emitRoom(room, 'player_left', { playerId: player.id, nickname: player.nickname, reason });
    if (room.players.size === 0) {
      clearTimeout(room.timers.tick); clearTimeout(room.timers.idle);
      this.rooms.delete(room.code);
      await this.repo.deleteRoom(room.id).catch(() => {});
      return;
    }
    if (room.hostId === player.id) { this.assignHost(room, true); }
    this.broadcastRoom(room);
  }

  async leave(room, playerId, socket) {
    const player = this.requirePlayer(room, playerId);
    if (socket) {
      socket.leave('room:' + room.code); socket.leave('p:' + player.id);
      socket.data.playerId = null; socket.data.roomCode = null;
    }
    await this.removePlayer(room, player, 'left');
  }

  setReady(room, playerId, ready) {
    this.requireLobby(room);
    const p = this.requirePlayer(room, playerId);
    p.isReady = p.id === room.hostId ? true : !!ready;
    this.repo.updatePlayer(p.id, { isReady: p.isReady }).catch(() => {});
    this.broadcastRoom(room);
  }

  changeAvatar(room, playerId, avatar) {
    this.requireLobby(room);
    if (!AVATARS.includes(avatar)) throw new AppError('BAD_AVATAR', 'Unknown avatar.');
    const p = this.requirePlayer(room, playerId);
    p.avatar = avatar;
    this.repo.updatePlayer(p.id, { avatar }).catch(() => {});
    this.broadcastRoom(room);
  }

  async kick(room, hostId, targetId) {
    this.requireHost(room, hostId);
    this.requireLobby(room);
    if (targetId === hostId) throw new AppError('BAD_TARGET', 'You cannot kick yourself.');
    const t = this.requirePlayer(room, targetId);
    this.emitPlayer(t.id, 'kicked', { roomCode: room.code });
    if (this.io) this.io.in('p:' + t.id).socketsLeave(['room:' + room.code, 'p:' + t.id]);
    await this.removePlayer(room, t, 'kicked');
  }

  async updateSettings(room, hostId, patch) {
    this.requireHost(room, hostId);
    this.requireLobby(room);
    if (patch.roomName !== undefined) room.name = cleanText(patch.roomName, 40) || room.name;
    if (patch.maxPlayers !== undefined) {
      const m = Math.floor(Number(patch.maxPlayers));
      if (!Number.isInteger(m) || m < MIN_PLAYERS || m > MAX_PLAYERS) throw new AppError('BAD_SETTINGS', `Max players must be ${MIN_PLAYERS}–${MAX_PLAYERS}.`);
      if (m < room.players.size) throw new AppError('BAD_SETTINGS', `There are already ${room.players.size} players in the room.`);
      room.maxPlayers = m;
    }
    if (patch.isPublic !== undefined) room.isPublic = patch.isPublic === true;
    if (patch.password !== undefined) {
      const pw = typeof patch.password === 'string' ? patch.password.slice(0, 40) : '';
      room.passwordHash = pw ? hashPassword(pw) : null;
    }
    if (patch.settings !== undefined) room.settings = normalizeSettings({ ...room.settings, ...patch.settings, editions: { ...room.settings.editions, ...((patch.settings || {}).editions || {}) } });
    await this.repo.updateRoom(room).catch((e) => console.error('[db] updateRoom', e.message));
    this.touch(room);
    this.broadcastRoom(room);
  }

  async returnToLobby(room, hostId) {
    this.requireHost(room, hostId);
    if (room.status === 'playing') throw new AppError('LOCKED', 'The game is still running.');
    clearTimeout(room.timers.tick);
    room.game = null; room.status = 'waiting';
    for (const p of [...room.players.values()]) {
      p.isReady = p.id === room.hostId;
      if (!p.connected && p.id !== room.hostId) { room.players.delete(p.id); this.repo.deletePlayer(p.id).catch(() => {}); }
    }
    await this.repo.updateRoom(room).catch(() => {});
    this.broadcastRoom(room);
    this.emitRoom(room, 'lobby_reset', {});
  }

  // ------------------------------------------------------------------ game
  async startGame(room, hostId) {
    this.requireHost(room, hostId);
    this.requireLobby(room);
    const active = [...room.players.values()].filter((p) => p.connected);
    if (active.length < MIN_PLAYERS) throw new AppError('NOT_ENOUGH', 'At least two active players are required to start.');
    const notReady = active.filter((p) => !p.isReady && p.id !== hostId);
    if (notReady.length) throw new AppError('NOT_READY', `Waiting for: ${notReady.map((p) => p.nickname).join(', ')}`);
    // drop players who are not connected
    for (const p of [...room.players.values()]) {
      if (!p.connected) { room.players.delete(p.id); this.repo.deletePlayer(p.id).catch(() => {}); }
    }
    const plan = buildDeckPlan(room.settings, active.length, Math.random);
    if (!plan.ok) throw new AppError('DECK_INVALID', plan.errors.join(' '));
    const seats = engine.shuffle(active.map((p) => ({ id: p.id, name: p.nickname, avatar: p.avatar })));
    const now = this.now();
    room.game = engine.createGame({
      gameId: crypto.randomUUID(), roomId: room.id, players: seats, plan,
      rules: { turnMs: room.settings.turnTimer * 1000, windowMs: this.config.NOPE_WINDOW_MS, graceMs: this.config.RECONNECT_GRACE_MS, promptMs: Math.max(60000, room.settings.turnTimer * 2000) },
      now,
    });
    room.status = 'playing';
    room.seen.clear();
    room.lockedPlan = plan.summary;
    for (const p of room.players.values()) { clearTimeout(room.timers.lobby.get(p.id)); }
    await this.repo.updateRoom(room);
    await this.repo.saveGame(room, room.game);
    this.touch(room);
    this.broadcastRoom(room);
    this.emitRoom(room, 'game_started', { gameId: room.game.id, deck: plan.summary, editions: plan.summary.editions });
    this.flushOutbox(room);
    this.broadcastGame(room);
    this.scheduleTick(room);
    this.scheduleBot(room);
  }

  /** Validates + executes one player's in-game action. */
  gameAction(room, playerId, raw) {
    this.requirePlayer(room, playerId);
    if (!room.game || room.game.status !== 'active') throw new AppError('NO_GAME', 'There is no active game.');
    if (!raw || !ACTION_TYPES.has(raw.type)) throw new AppError('BAD_ACTION', 'Unknown action.');
    const action = { type: raw.type };
    if (Array.isArray(raw.cardIds)) action.cardIds = raw.cardIds.slice(0, raw.type === 'arrange_hand' ? 80 : 6).map((x) => String(x).slice(0, 24));
    for (const k of ['cardId', 'targetId', 'named', 'asCard', 'mode', 'choice']) if (typeof raw[k] === 'string') action[k] = raw[k].slice(0, 40);
    if (raw.position !== undefined) action.position = Number(raw.position);
    // action id de-duplication
    if (raw.actionId !== undefined) {
      const aid = String(raw.actionId).slice(0, 64);
      let set = room.seen.get(playerId);
      if (!set) { set = new Set(); room.seen.set(playerId, set); }
      if (set.has(aid)) return { duplicate: true };
      set.add(aid);
      if (set.size > 200) set.delete(set.values().next().value);
    }
    const res = engine.act(room.game, playerId, action, this.now());
    if (!res.ok) throw new AppError('ILLEGAL', res.error);
    this.touch(room);
    this.afterGameChange(room);
    return {};
  }

  // ------------------------------------------------------------------ spectators
  /** Watch a running game without a seat: public information only, no session, no actions. */
  async watchRoom({ roomCode, password }, socket) {
    const room = await this.getRoom(roomCode);
    if (!room) throw new AppError('ROOM_NOT_FOUND', 'Room not found. Check the code and try again.');
    if (room.passwordHash && !checkPassword(password, room.passwordHash)) throw new AppError('BAD_PASSWORD', 'Invalid room password.');
    if (!room.game) throw new AppError('NOT_STARTED', 'The game has not started yet. Come back when it begins!');
    const watching = this.io ? (this.io.sockets.adapter.rooms.get('spec:' + room.code) || new Set()).size : 0;
    if (watching >= 30) throw new AppError('ROOM_FULL', 'Too many spectators.');
    socket.join('room:' + room.code);
    socket.join('spec:' + room.code);
    socket.data.spectatorOf = room.code;
    return { roomCode: room.code, room: this.roomView(room), game: engine.viewFor(room.game, null) };
  }

  // ------------------------------------------------------------------ bots
  async addBot(room, hostId, level = 'normal') {
    if (!botBrain.LEVELS.includes(level)) level = 'normal';
    this.requireHost(room, hostId);
    this.requireLobby(room);
    if (room.players.size >= room.maxPlayers) throw new AppError('ROOM_FULL', 'The room is full.');
    const taken = new Set([...room.players.values()].map((p) => p.nickname.toLowerCase()));
    const name = NAMES.map((n) => 'Bot ' + n).find((n) => !taken.has(n.toLowerCase())) || 'Bot ' + crypto.randomUUID().slice(0, 4);
    const player = {
      id: crypto.randomUUID(), nickname: name, avatar: 'bot', tokenHash: 'bot:' + level, isHost: false, isReady: true, isBot: true, botLevel: level,
      connected: true, disconnectedAt: null, joinedAt: this.now(), sockets: new Set(),
    };
    room.players.set(player.id, player);
    try { await this.repo.insertPlayerLocked(room, player); } catch (e) { room.players.delete(player.id); throw e; }
    this.touch(room);
    this.broadcastRoom(room);
  }

  hasLiveGames() {
    for (const r of this.rooms.values()) if (r.status === 'playing' && [...r.players.values()].some((p) => p.connected && !p.isBot)) return true;
    return false;
  }

  /** Bots think for a moment, then act: resolve their own prompts or take their turn. */
  scheduleBot(room) {
    clearTimeout(room.timers.bot);
    const g = room.game;
    if (!g || g.status !== 'active' || g.paused) return;
    if (g.window) return this.scheduleBotNope(room);
    const botId = g.prompt ? g.prompt.playerId : g.turn && !g.turn.pending ? g.turn.playerId : null;
    const bot = botId && room.players.get(botId);
    if (!bot || !bot.isBot) return;
    const base = this.config.BOT_DELAY_MS != null ? this.config.BOT_DELAY_MS : 900;
    room.timers.bot = setTimeout(() => this.botStep(room, botId), base + Math.random() * base);
    room.timers.bot.unref && room.timers.bot.unref();
  }
  /** Bots may Nope while a window is open (smart bots protect themselves and counter-Nope). */
  scheduleBotNope(room) {
    const g = room.game;
    const wid = g.window.id;
    const noper = [...room.players.values()].find((p) => p.isBot && botBrain.shouldNope(g, p.id, p.botLevel, () => 0));
    // eligibility check only; the real dice roll happens when the timer fires
    if (!noper) return;
    const base = this.config.BOT_DELAY_MS != null ? this.config.BOT_DELAY_MS : 700;
    room.timers.botNope = setTimeout(() => {
      try {
        const gg = room.game;
        if (!gg || !gg.window || gg.window.id !== wid || gg.paused) return;
        const p = [...room.players.values()].find((x) => x.isBot && botBrain.shouldNope(gg, x.id, x.botLevel));
        if (!p) return;
        const r = engine.act(gg, p.id, { type: 'nope_action' }, this.now());
        if (r.ok) { this.touch(room); this.afterGameChange(room); }
      } catch (e) { console.error('[bot nope]', e); }
    }, base + Math.random() * base);
    room.timers.botNope.unref && room.timers.botNope.unref();
  }

  botStep(room, botId) {
    try {
      const g = room.game;
      if (!g || g.status !== 'active' || g.paused || g.window) return;
      if (g.prompt) {
        if (g.prompt.playerId !== botId) return;
        const level = (room.players.get(botId) || {}).botLevel || 'normal';
        const pos = g.prompt.type === 'insert' ? botBrain.insertPosition(g, level) : null;
        if (pos !== null) { const r = engine.act(g, botId, { type: 'insert_explosion', position: pos }, this.now()); if (!r.ok) engine.autoResolve(g, this.now()); this.touch(room); this.afterGameChange(room); return; }
        const mode = g.prompt.type === 'explosion' ? botBrain.explosionMode(engine.viewFor(g, botId).prompt.options, Object.values(g.players).filter((x) => x.alive).length) : null;
        if (mode) { const r = engine.act(g, botId, { type: 'use_defuse', mode }, this.now()); if (!r.ok) engine.autoResolve(g, this.now()); }
        else engine.autoResolve(g, this.now());
      } else if (g.turn && g.turn.playerId === botId && !g.turn.pending) {
        const me = g.players[botId];
        const key = botId + ':' + me.stats.drawn;
        if (!room.botTurn || room.botTurn.key !== key) room.botTurn = { key, n: 0 };
        const action = botBrain.decide(g, botId, Math.random, room.botTurn.n, (room.players.get(botId) || {}).botLevel || 'normal');
        let res = { ok: false };
        if (action) { room.botTurn.n++; res = engine.act(g, botId, action, this.now()); }
        if (!res.ok) res = engine.act(g, botId, { type: 'draw_card' }, this.now());
      } else return;
      this.touch(room);
      this.afterGameChange(room);
    } catch (e) { console.error('[bot]', e); }
  }

  // ------------------------------------------------------------------ rematch & votes
  async rematch(room, hostId) {
    this.requireHost(room, hostId);
    if (!room.game || room.game.status !== 'ended') throw new AppError('LOCKED', 'The game is not over yet.');
    await this.returnToLobby(room, hostId);
    for (const p of room.players.values()) if (p.connected) p.isReady = true;
    await this.startGame(room, hostId);
  }

  /** Vote to drop a disconnected player. The host can remove them straight away. */
  async voteRemove(room, voterId, targetId) {
    const g = room.game;
    if (!g || g.status !== 'active') throw new AppError('ILLEGAL', 'No game is running.');
    const voter = this.requirePlayer(room, voterId), target = this.requirePlayer(room, targetId);
    if (!voter.connected || voter.isBot || !g.players[voterId] || !g.players[voterId].alive) throw new AppError('ILLEGAL', 'Only players still in the game can vote.');
    if (target.connected || !g.players[targetId] || !g.players[targetId].alive) throw new AppError('ILLEGAL', 'That player is not offline.');
    room.votes = room.votes || new Map();
    const set = room.votes.get(targetId) || new Set();
    set.add(voterId); room.votes.set(targetId, set);
    const humans = [...room.players.values()].filter((p) => p.connected && !p.isBot && g.players[p.id] && g.players[p.id].alive);
    const need = Math.floor(humans.length / 2) + 1;
    const votes = humans.filter((p) => set.has(p.id)).length;
    if (voterId === room.hostId || votes >= need) {
      room.votes.delete(targetId);
      await this.removePlayer(room, target, 'removed');
      return;
    }
    this.emitRoom(room, 'remove_vote', { targetId, votes, need });
  }

  pauseGame(room, playerId, paused) {
    if (!room.game || room.game.status !== 'active') throw new AppError('ILLEGAL', 'There is no running game.');
    if (playerId !== room.hostId) throw new AppError('NOT_HOST', 'Only the host can pause the game.');
    const res = paused ? engine.pauseGame(room.game, playerId, this.now()) : engine.resumeGame(room.game, this.now());
    if (!res.ok) throw new AppError('ILLEGAL', res.error);
    this.touch(room);
    this.afterGameChange(room);
  }

  afterGameChange(room) {
    this.flushOutbox(room);
    this.broadcastGame(room);
    if (room.game.status === 'ended') { this.handleGameEnd(room); return; }
    this.scheduleTick(room);
    this.scheduleBot(room);
    this.persistGameSoon(room);
  }

  scheduleTick(room) {
    clearTimeout(room.timers.tick);
    const g = room.game;
    if (!g || g.status !== 'active') return;
    const d = engine.nextDeadline(g);
    if (d == null) return;
    const delay = Math.min(2 ** 31 - 1, Math.max(25, d - this.now()));
    room.timers.tick = setTimeout(() => this.runTick(room), delay);
    room.timers.tick.unref && room.timers.tick.unref();
  }
  runTick(room) {
    try {
      const changed = engine.tick(room.game, this.now());
      if (changed) this.afterGameChange(room); else this.scheduleTick(room);
    } catch (e) { console.error('[tick]', e); }
  }

  persistGameSoon(room) {
    if (!this.repo.enabled() || room.timers.persist) return;
    room.timers.persist = setTimeout(async () => {
      room.timers.persist = null;
      try { if (room.game) await this.repo.saveGame(room, room.game); } catch (e) { console.error('[db] saveGame', e.message); }
    }, this.config.PERSIST_DEBOUNCE_MS);
    room.timers.persist.unref && room.timers.persist.unref();
  }
  async flush(room) {
    clearTimeout(room.timers.persist); room.timers.persist = null;
    if (room.game && this.repo.enabled()) {
      try { await this.repo.saveGame(room, room.game); } catch (e) { console.error('[db] flush', e.message); }
    }
  }

  async handleGameEnd(room) {
    clearTimeout(room.timers.tick);
    room.status = 'ended';
    try {
      await this.repo.updateRoom(room);
      await this.flush(room);
      await this.repo.saveHistory({ ...room.game.summary, roomName: room.name, roomCode: room.code });
    } catch (e) { console.error('[db] history', e.message); }
    this.broadcastRoom(room);
  }

  async flushAll() { for (const r of this.rooms.values()) await this.flush(r); }
  shutdown() {
    for (const r of this.rooms.values()) {
      clearTimeout(r.timers.tick); clearTimeout(r.timers.host); clearTimeout(r.timers.idle);
      for (const t of r.timers.lobby.values()) clearTimeout(t);
    }
  }
}

module.exports = { RoomManager, Room };
