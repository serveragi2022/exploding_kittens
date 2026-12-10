'use strict';
// Runs only when DATABASE_URL is set (real PostgreSQL): verifies SQL, transactions, history and restart recovery.
const test = require('node:test');
const assert = require('node:assert/strict');

const URL = process.env.DATABASE_URL;
const skip = URL ? false : 'DATABASE_URL not set';

test('PostgreSQL: persistence, history and restart recovery', { skip }, async () => {
  const { config } = require('../src/config');
  config.DATABASE_URL = URL;
  const repo = require('../src/database/repo');
  const { RoomManager } = require('../src/rooms/roomManager');
  const engine = require('../src/game/engine');
  repo.init();
  await repo.migrate();
  await repo.migrate(); // idempotent
  const cfg = { ...config, NOPE_WINDOW_MS: 50, PERSIST_DEBOUNCE_MS: 5, HOST_GRACE_MS: 1000, LOBBY_REMOVE_MS: 5000, ROOM_IDLE_UNLOAD_MS: 60000 };
  const m1 = new RoomManager({ repo, config: cfg });
  const { room, player: host, token } = await m1.createRoom({ nickname: 'DbHost', maxPlayers: 15, password: 'pw' });
  try {
    // simultaneous joins are capped by the row-locked transaction + in-memory reservation
    const res = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => m1.joinRoom({ roomCode: room.code, nickname: 'P' + i, password: 'pw' })));
    assert.equal(res.filter((r) => r.status === 'fulfilled').length, 14);
    const { rows } = await repo.tx((c) => c.query('SELECT count(*)::int n FROM players WHERE room_id=$1', [room.id]));
    assert.equal(rows[0].n, 15);
    for (const p of room.players.values()) { p.connected = true; p.isReady = true; }
    await m1.startGame(room, host.id);
    const cur = room.game.turn.playerId;
    room.game.deck = room.game.deck.filter((c) => !['exploding_kitten', 'imploding_kitten'].includes(c.type));
    m1.gameAction(room, cur, { type: 'draw_card' });
    await m1.flushAll();
    m1.shutdown();

    // "restart": new manager, same database
    const m2 = new RoomManager({ repo, config: cfg });
    assert.ok((await m2.recoverAll()) >= 1);
    const rec = await m2.getRoom(room.code);
    assert.equal(rec.status, 'playing');
    assert.equal(rec.players.size, 15);
    assert.equal(rec.game.deck.length, room.game.deck.length);
    const r = await m2.reconnect({ roomCode: room.code, token }, { id: 's1', data: {}, join() {}, emit() {} });
    assert.equal(engine.viewFor(rec.game, r.player.id).you.hand.length, room.game.players[host.id].hand.length);

    // finish the game by forfeits -> history row
    for (const p of [...rec.players.values()]) { if (p.id !== host.id && rec.game.status === 'active') await m2.removePlayer(rec, p, 'left'); }
    await new Promise((r2) => setTimeout(r2, 100));
    assert.equal(rec.game.status, 'ended');
    const hist = await repo.listHistory(5);
    assert.ok(hist.some((h) => h.game_id === rec.game.id && h.result_data.roomCode === room.code));
    const gp = await repo.tx((c) => c.query('SELECT count(*)::int n FROM game_players WHERE game_id=$1', [rec.game.id]));
    assert.equal(gp.rows[0].n, 15);
    m2.shutdown();
  } finally {
    await repo.deleteRoom(room.id);
    await repo.close();
  }
});
