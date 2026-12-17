'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms/roomManager');
const engine = require('../src/game/engine');

/** In-memory stand-in for repo.js (same interface) – lets us test persistence + recovery logic. */
function fakeRepo() {
  const rooms = new Map(); const players = new Map(); const games = new Map(); const history = [];
  return {
    _rooms: rooms, _games: games, history,
    enabled: () => true,
    async roomCodeExists(c) { return [...rooms.values()].some((r) => r.room_code === c); },
    async insertRoomWithHost(room, host) {
      rooms.set(room.id, { id: room.id, room_code: room.code, room_name: room.name, host_player_id: host.id, max_players: room.maxPlayers, status: room.status, settings: room.persistSettings(), created_at: new Date(), updated_at: new Date() });
      players.set(host.id, { id: host.id, room_id: room.id, nickname: host.nickname, avatar: host.avatar, session_token_hash: host.tokenHash, is_host: true, is_ready: true, is_connected: true, joined_at: new Date(host.joinedAt) });
    },
    async insertPlayerLocked(room, p) {
      const n = [...players.values()].filter((x) => x.room_id === room.id).length;
      if (n >= room.maxPlayers) throw Object.assign(new Error('full'), { code: 'ROOM_FULL' });
      players.set(p.id, { id: p.id, room_id: room.id, nickname: p.nickname, avatar: p.avatar, session_token_hash: p.tokenHash, is_host: false, is_ready: false, is_connected: true, joined_at: new Date(p.joinedAt) });
    },
    async updatePlayer(id, f) { const p = players.get(id); if (p) { if (f.isHost !== undefined) p.is_host = f.isHost; if (f.isReady !== undefined) p.is_ready = f.isReady; if (f.avatar) p.avatar = f.avatar; if (f.connected !== undefined) p.is_connected = f.connected; } },
    async deletePlayer(id) { players.delete(id); },
    async updateRoom(room) { const r = rooms.get(room.id); if (r) Object.assign(r, { room_name: room.name, host_player_id: room.hostId, max_players: room.maxPlayers, status: room.status, settings: JSON.parse(JSON.stringify(room.persistSettings())), updated_at: new Date() }); },
    async deleteRoom(id) { rooms.delete(id); },
    async saveGame(room, s) { games.set(room.id, JSON.parse(JSON.stringify(s))); },
    async saveHistory(h) { history.push(h); },
    async listHistory() { return history; },
    async loadRoomByCode(code) { const r = [...rooms.values()].find((x) => x.room_code === code); return r ? this._pack(r) : null; },
    _pack(r) { return { room: r, players: [...players.values()].filter((p) => p.room_id === r.id), engineState: games.get(r.id) || null }; },
    async loadRecoverable() { return [...rooms.values()].map((r) => this._pack(r)); },
    async purgeOld() { return 0; },
  };
}
const cfg = { NOPE_WINDOW_MS: 50, RECONNECT_GRACE_MS: 20, HOST_GRACE_MS: 20, LOBBY_REMOVE_MS: 30, ROOM_IDLE_UNLOAD_MS: 60000, PERSIST_DEBOUNCE_MS: 5 };
const mgr = (repo = fakeRepo()) => new RoomManager({ repo, config: cfg });
const fakeSocket = (id) => ({ id, data: {}, join() {}, leave() {}, emit() {} });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const codeOf = async (m) => (await m.createRoom({ nickname: 'Host', avatar: 'cat', maxPlayers: 15, roomName: 'Test' }));

test('room codes are 6 chars, creator is host, settings sanitised', async () => {
  const m = mgr();
  const { room, player, token } = await m.createRoom({ nickname: ' <b>Host</b> ', avatar: 'cat', maxPlayers: 4, roomName: '<script>x</script>', isPublic: true, password: 'pw' });
  assert.match(room.code, /^[A-Z2-9]{6}$/);
  assert.equal(room.hostId, player.id);
  assert.ok(!/[<>]/.test(player.nickname) && !/[<>]/.test(room.name));
  assert.ok(token.length > 30);
  assert.notEqual(player.tokenHash, token); // only a hash is stored
  const view = m.roomView(room);
  assert.equal(view.hasPassword, true); assert.equal(JSON.stringify(view).includes('passwordHash'), false);
  assert.equal(JSON.stringify(view).includes(player.tokenHash), false);
  await assert.rejects(m.createRoom({ nickname: 'x', maxPlayers: 16 }), /Max players/);
  await assert.rejects(m.createRoom({ nickname: '', maxPlayers: 4 }), /nickname/);
});

test('join errors: not found, bad password, nickname used, full, started', async () => {
  const m = mgr();
  const { room } = await m.createRoom({ nickname: 'Host', avatar: 'cat', maxPlayers: 2, password: 'secret' });
  await assert.rejects(m.joinRoom({ roomCode: 'ZZZZZZ', nickname: 'a' }), (e) => e.code === 'ROOM_NOT_FOUND');
  await assert.rejects(m.joinRoom({ roomCode: room.code, nickname: 'a', password: 'nope' }), (e) => e.code === 'BAD_PASSWORD');
  await assert.rejects(m.joinRoom({ roomCode: room.code, nickname: 'HOST', password: 'secret' }), (e) => e.code === 'NICKNAME_TAKEN');
  const ok = await m.joinRoom({ roomCode: room.code.toLowerCase(), nickname: 'Bob', password: 'secret' });
  assert.ok(ok.token);
  await assert.rejects(m.joinRoom({ roomCode: room.code, nickname: 'Cy', password: 'secret' }), (e) => e.code === 'ROOM_FULL');
  const h = [...room.players.values()][0]; h.connected = true; ok.player.isReady = true;
  await m.startGame(room, room.hostId);
  await assert.rejects(m.joinRoom({ roomCode: room.code, nickname: 'Late', password: 'secret' }), (e) => e.code === 'GAME_STARTED');
});

test('15 players fit; the 16th is rejected; simultaneous joins never overfill', async () => {
  const m = mgr();
  const { room } = await codeOf(m);
  const results = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => m.joinRoom({ roomCode: room.code, nickname: 'Player' + i })));
  const okN = results.filter((r) => r.status === 'fulfilled').length;
  const full = results.filter((r) => r.status === 'rejected' && r.reason.code === 'ROOM_FULL').length;
  assert.equal(okN, 14); // + host = 15
  assert.equal(full, 11);
  assert.equal(room.players.size, 15);
  await assert.rejects(m.joinRoom({ roomCode: room.code, nickname: 'Sixteenth' }), (e) => e.code === 'ROOM_FULL');
  // identical nicknames joining simultaneously: exactly one wins
  const r2 = await m.createRoom({ nickname: 'H2', maxPlayers: 8 });
  const dup = await Promise.allSettled([1, 2, 3, 4].map(() => m.joinRoom({ roomCode: r2.room.code, nickname: 'Same' })));
  assert.equal(dup.filter((x) => x.status === 'fulfilled').length, 1);
});

test('multiple rooms are isolated', async () => {
  const m = mgr();
  const a = await m.createRoom({ nickname: 'A', maxPlayers: 4 }); const b = await m.createRoom({ nickname: 'B', maxPlayers: 4 });
  await m.joinRoom({ roomCode: a.room.code, nickname: 'x' });
  assert.equal(a.room.players.size, 2); assert.equal(b.room.players.size, 1);
  assert.notEqual(a.room.code, b.room.code);
  assert.equal(m.publicRooms().length, 0); // private by default
});

test('start requires 2 active, ready players; host can start; game locks settings', async () => {
  const m = mgr();
  const { room, player: host } = await m.createRoom({ nickname: 'Host', maxPlayers: 5 });
  await assert.rejects(m.startGame(room, host.id), (e) => e.code === 'NOT_ENOUGH');
  const { player: g } = await m.joinRoom({ roomCode: room.code, nickname: 'Guest' });
  await assert.rejects(m.startGame(room, host.id), (e) => e.code === 'NOT_READY');
  await assert.rejects(m.startGame(room, g.id), (e) => e.code === 'NOT_HOST');
  m.setReady(room, g.id, true);
  await m.updateSettings(room, host.id, { settings: { editions: { zombie: true } } });
  assert.equal(room.settings.editions.zombie, true);
  await m.startGame(room, host.id);
  assert.equal(room.status, 'playing');
  assert.ok(room.game);
  await assert.rejects(m.updateSettings(room, host.id, { settings: { editions: { zombie: false } } }), (e) => e.code === 'LOCKED');
  assert.ok(room.game.cardTypes.includes('zombie_kitten'));
});

test('kick, leave and automatic host transfer', async () => {
  const m = mgr();
  const { room, player: host } = await m.createRoom({ nickname: 'Host', maxPlayers: 5 });
  const a = await m.joinRoom({ roomCode: room.code, nickname: 'A' });
  const b = await m.joinRoom({ roomCode: room.code, nickname: 'B' });
  await assert.rejects(m.kick(room, a.player.id, b.player.id), (e) => e.code === 'NOT_HOST');
  await m.kick(room, host.id, b.player.id);
  assert.equal(room.players.has(b.player.id), false);
  await m.leave(room, host.id, null);
  assert.equal(room.hostId, a.player.id);
  assert.equal(room.players.get(a.player.id).isReady, true);
});

test('host disconnect transfers host after the grace period; reconnect cancels it', async () => {
  const m = mgr();
  const { room, player: host, token } = await m.createRoom({ nickname: 'Host', maxPlayers: 5 });
  const a = await m.joinRoom({ roomCode: room.code, nickname: 'A' });
  const sock = fakeSocket('s1'); m.attachSocket(room, host, sock);
  const sockA = fakeSocket('s2'); m.attachSocket(room, a.player, sockA);
  m.onSocketClosed(sock);
  assert.equal(host.connected, false);
  await wait(60);
  assert.equal(room.hostId, a.player.id);
  // another room: reconnect in time keeps host
  const r2 = await m.createRoom({ nickname: 'H', maxPlayers: 4 });
  await m.joinRoom({ roomCode: r2.room.code, nickname: 'Q' });
  const s3 = fakeSocket('s3'); m.attachSocket(r2.room, r2.player, s3);
  m.onSocketClosed(s3);
  const s4 = fakeSocket('s4');
  await m.reconnect({ roomCode: r2.room.code, token: r2.token }, s4);
  await wait(50);
  assert.equal(r2.room.hostId, r2.player.id);
  assert.equal(token.length > 20, true);
});

test('reconnection requires the secret token; restores seat, cards and turn', async () => {
  const m = mgr();
  const { room, player: host, token } = await m.createRoom({ nickname: 'Host', maxPlayers: 5 });
  const g = await m.joinRoom({ roomCode: room.code, nickname: 'Guest' });
  m.attachSocket(room, host, fakeSocket('a')); m.attachSocket(room, g.player, fakeSocket('b'));
  m.setReady(room, g.player.id, true);
  await m.startGame(room, host.id);
  const hand = room.game.players[host.id].hand.map((c) => c.id);
  const s1 = fakeSocket('a');
  m.onSocketClosed({ id: 'a', data: { playerId: host.id, roomCode: room.code } });
  assert.equal(room.game.players[host.id].connected, false);
  assert.equal(engine.viewFor(room.game, g.player.id).players.find((p) => p.id === host.id).status === 'disconnected' || room.game.status !== 'active', true);
  await assert.rejects(m.reconnect({ roomCode: room.code, token: 'x'.repeat(43) }, s1), (e) => e.code === 'INVALID_SESSION');
  await assert.rejects(m.reconnect({ roomCode: room.code, token: g.token.slice(1) + 'a' }, s1), (e) => e.code === 'INVALID_SESSION');
  const r = await m.reconnect({ roomCode: room.code, token }, s1);
  assert.equal(r.player.id, host.id);
  assert.equal(room.game.players[host.id].connected, true);
  assert.deepEqual(engine.viewFor(room.game, host.id).you.hand.map((c) => c.id), hand);
});

test('game actions: validation, ownership and action-id de-duplication', async () => {
  const m = mgr();
  const { room, player: host } = await m.createRoom({ nickname: 'Host', maxPlayers: 5 });
  const g = await m.joinRoom({ roomCode: room.code, nickname: 'Guest' });
  m.setReady(room, g.player.id, true);
  await m.startGame(room, host.id);
  const cur = room.game.turn.playerId; const other = cur === host.id ? g.player.id : host.id;
  room.game.deck = room.game.deck.filter((c) => !['exploding_kitten', 'imploding_kitten'].includes(c.type));
  assert.throws(() => m.gameAction(room, other, { type: 'draw_card' }), /turn/);
  assert.throws(() => m.gameAction(room, cur, { type: 'hack' }), /Unknown/);
  assert.throws(() => m.gameAction(room, cur, { type: 'play_card', cardIds: ['c99999'] }), /do not hold/);
  m.gameAction(room, cur, { type: 'draw_card', actionId: 'a1' });
  assert.equal(room.game.turn.playerId, other);
  const dup = m.gameAction(room, cur, { type: 'draw_card', actionId: 'a1' });
  assert.equal(dup.duplicate, true);
  assert.equal(room.game.turn.playerId, other); // not applied twice
});

test('backend restart recovery: rooms, players and an in-progress game come back from the database', async () => {
  const repo = fakeRepo();
  const m1 = mgr(repo);
  const { room, player: host, token } = await m1.createRoom({ nickname: 'Host', maxPlayers: 5, password: 'pw' });
  const g = await m1.joinRoom({ roomCode: room.code, nickname: 'Guest', password: 'pw' });
  m1.setReady(room, g.player.id, true);
  await m1.startGame(room, host.id);
  const cur = room.game.turn.playerId;
  room.game.deck = room.game.deck.filter((c) => !['exploding_kitten', 'imploding_kitten'].includes(c.type));
  m1.gameAction(room, cur, { type: 'draw_card' });
  await m1.flushAll();
  const expectedHand = room.game.players[host.id].hand.map((c) => c.id);
  const deckLen = room.game.deck.length;
  m1.shutdown();
  // "restart": brand new manager, same database
  const m2 = mgr(repo);
  assert.equal(await m2.recoverAll(), 1);
  const rec = await m2.getRoom(room.code);
  assert.equal(rec.status, 'playing');
  assert.equal(rec.game.deck.length, deckLen);
  assert.equal(rec.players.size, 2);
  const r = await m2.reconnect({ roomCode: room.code, token }, fakeSocket('n1'));
  assert.deepEqual(engine.viewFor(rec.game, r.player.id).you.hand.map((c) => c.id), expectedHand);
  assert.equal(rec.game.turn.playerId, room.game.turn.playerId);
  // password survives too
  await assert.rejects(m2.joinRoom({ roomCode: room.code, nickname: 'Z', password: 'pw' }), (e) => e.code === 'GAME_STARTED');
  m2.shutdown();
});

test('game over stores history; host can return everyone to the lobby', async () => {
  const repo = fakeRepo();
  const m = mgr(repo);
  const { room, player: host } = await m.createRoom({ nickname: 'Host', maxPlayers: 5 });
  const g = await m.joinRoom({ roomCode: room.code, nickname: 'Guest' });
  m.setReady(room, g.player.id, true);
  await m.startGame(room, host.id);
  await m.removePlayer(room, room.players.get(g.player.id), 'left'); // forfeit => host wins
  await wait(20);
  assert.equal(room.game.status, 'ended');
  assert.equal(room.game.winnerId, host.id);
  assert.equal(repo.history.length, 1);
  assert.equal(repo.history[0].winnerName, 'Host');
  await m.returnToLobby(room, host.id);
  assert.equal(room.status, 'waiting'); assert.equal(room.game, null);
});

test('bots: host adds bots, they play their own turns, game finishes, host can rematch', async () => {
  const m = new RoomManager({ repo: fakeRepo(), config: { ...cfg, BOT_DELAY_MS: 1 } });
  const { room, player: host } = await m.createRoom({ nickname: 'Host', avatar: 'cat', maxPlayers: 6, roomName: 'Bots' });
  await m.addBot(room, host.id); await m.addBot(room, host.id);
  assert.equal(m.playerList(room).filter((p) => p.isBot).length, 2);
  await assert.rejects(m.addBot(room, 'someone-else'), /host/i);
  await m.startGame(room, host.id);
  const g = room.game;
  const until = Date.now() + 8000;
  while (g.status === 'active' && Date.now() < until) {
    if (g.turn && g.turn.playerId === host.id && !g.window && !g.prompt && !g.turn.pending) m.gameAction(room, host.id, { type: 'draw_card' });
    else if (g.prompt && g.prompt.playerId === host.id) { engine.autoResolve(g, Date.now()); m.afterGameChange(room); }
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.equal(g.status, 'ended', 'game with bots reaches a winner');
  assert.ok(g.log.some((l) => /Bot /.test(l.text || l.msg || '')), 'bots acted');
  await m.rematch(room, host.id);
  assert.equal(room.status, 'playing');
  assert.notEqual(room.game.id, g.id);
  clearTimeout(room.timers.tick); clearTimeout(room.timers.bot);
});

test('offline players can be voted out (majority) or removed by the host', async () => {
  const m = new RoomManager({ repo: fakeRepo(), config: { ...cfg, RECONNECT_GRACE_MS: 60000 } });
  const { room, player: host } = await m.createRoom({ nickname: 'Host', avatar: 'cat', maxPlayers: 6, roomName: 'Votes' });
  const mk = async (n) => { const j = await m.joinRoom({ roomCode: room.code, nickname: n }); j.player.isReady = true; return j.player; };
  const a = await mk('A'), b = await mk('B'), c = await mk('C');
  room.players.get(host.id).connected = true;
  await m.startGame(room, host.id);
  m.markDisconnected(room, c);
  await assert.rejects(m.voteRemove(room, host.id, a.id), /not offline/);
  await m.voteRemove(room, a.id, c.id); // 1 vote, 2 needed (3 humans online)
  assert.equal(room.game.players[c.id].alive, true);
  await m.voteRemove(room, b.id, c.id); // majority reached
  assert.equal(room.game.players[c.id].alive, false);
  // the host can remove an offline player immediately
  m.markDisconnected(room, b);
  await m.voteRemove(room, host.id, b.id);
  assert.equal(room.game.players[b.id].alive, false);
  clearTimeout(room.timers.tick); clearTimeout(room.timers.bot);
});

test('spectators get the public table (no hand) and cannot act', async () => {
  const m = new RoomManager({ repo: fakeRepo(), config: { ...cfg, BOT_DELAY_MS: 1 } });
  const { room, player: host } = await m.createRoom({ nickname: 'Host', avatar: 'cat', maxPlayers: 4, roomName: 'Watch' });
  const sock = { id: 's1', data: {}, joined: [], join(r) { this.joined.push(r); }, leave() {}, emit() {} };
  await assert.rejects(m.watchRoom({ roomCode: room.code }, sock), /not started/i);
  await m.addBot(room, host.id, 'smart'); await m.startGame(room, host.id);
  const res = await m.watchRoom({ roomCode: room.code }, sock);
  assert.equal(res.game.you, null);
  assert.ok(res.game.players.length === 2 && res.game.deckCount > 0);
  assert.ok(sock.joined.includes('spec:' + room.code));
  assert.equal(m.playerList(room).find((p) => p.isBot).botLevel, 'smart');
  clearTimeout(room.timers.tick); clearTimeout(room.timers.bot); clearTimeout(room.timers.botNope);
});

test('chat: trims text, rate-limits bursts; voice: only members can signal, roster drops leavers', async () => {
  const m = new RoomManager({ repo: fakeRepo(), config: cfg });
  const { room, player: host } = await m.createRoom({ nickname: 'Host', avatar: 'cat', maxPlayers: 4, roomName: 'Chat' });
  const j = await m.joinRoom({ roomCode: room.code, nickname: 'Guest' });
  const guest = j.player;
  assert.throws(() => m.sendChat(room, host.id, { text: '   ' }), /Type a message/);
  for (let i = 0; i < 6; i++) m.sendChat(room, host.id, { text: 'hi ' + i });
  assert.throws(() => m.sendChat(room, host.id, { text: 'one more' }), /Slow down/);
  m.sendChat(room, guest.id, { text: 'other player is not limited' });
  assert.throws(() => m.voiceSignal(room, host.id, { to: guest.id, data: { sdp: {} } }), /Turn on the mic/);
  m.voiceJoin(room, host.id); m.voiceJoin(room, guest.id);
  assert.deepEqual([...room.voice].sort(), [host.id, guest.id].sort());
  m.voiceSignal(room, host.id, { to: guest.id, data: { sdp: { type: 'offer' } } }); // relays silently
  m.voiceSignal(room, host.id, { to: 'stranger', data: { sdp: {} } }); // not a member: ignored
  m.voiceLeave(room, guest.id);
  assert.deepEqual([...room.voice], [host.id]);
});
