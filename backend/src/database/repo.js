'use strict';
/**
 * PostgreSQL access layer (pg Pool, parameterised queries only => SQL-injection safe).
 * When DATABASE_URL is missing the repo degrades to no-ops so unit tests / quick local
 * demos still run (the server logs a loud warning; production requires a database).
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { config } = require('../config');

let pool = null;

function enabled() { return !!pool; }

function init() {
  if (!config.DATABASE_URL) {
    console.warn('[db] DATABASE_URL not set – persistence DISABLED (state is memory-only).');
    return null;
  }
  if (pool) return pool;
  const needsSsl = /render\.com|neon\.tech|supabase\.co|sslmode=require/.test(config.DATABASE_URL) || process.env.PGSSL === 'true';
  pool = new Pool({
    connectionString: config.DATABASE_URL,
    max: config.PG_POOL_MAX,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on('error', (e) => console.error('[db] idle client error', e.message));
  return pool;
}

async function migrate() {
  if (!pool) return;
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    await pool.query(sql);
  }
}

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    throw e;
  } finally {
    client.release();
  }
}

async function ping() { if (!pool) return true; await pool.query('SELECT 1'); return true; }

// ---- rooms / players ---------------------------------------------------------------
async function insertRoomWithHost(room, host) {
  if (!pool) return;
  await tx(async (c) => {
    await c.query(
      `INSERT INTO rooms (id, room_code, room_name, host_player_id, max_players, status, settings) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [room.id, room.code, room.name, host.id, room.maxPlayers, room.status, JSON.stringify(room.persistSettings())]
    );
    await c.query(
      `INSERT INTO players (id, room_id, nickname, avatar, session_token_hash, is_host, is_ready, is_connected) VALUES ($1,$2,$3,$4,$5,true,true,true)`,
      [host.id, room.id, host.nickname, host.avatar, host.tokenHash]
    );
  });
}

/** Serialises concurrent joins on the same room using a row lock; enforces capacity in SQL too. */
async function insertPlayerLocked(room, p) {
  if (!pool) return;
  await tx(async (c) => {
    await c.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE', [room.id]);
    const { rows } = await c.query('SELECT count(*)::int AS n FROM players WHERE room_id=$1', [room.id]);
    if (rows[0].n >= room.maxPlayers) throw Object.assign(new Error('Room is full'), { code: 'ROOM_FULL' });
    await c.query(
      `INSERT INTO players (id, room_id, nickname, avatar, session_token_hash, is_host, is_ready, is_connected) VALUES ($1,$2,$3,$4,$5,false,false,true)`,
      [p.id, room.id, p.nickname, p.avatar, p.tokenHash]
    );
  });
}

async function updatePlayer(id, f) {
  if (!pool) return;
  const map = { avatar: 'avatar', isHost: 'is_host', isReady: 'is_ready', connected: 'is_connected' };
  const sets = []; const vals = [];
  for (const [k, col] of Object.entries(map)) if (f[k] !== undefined) { vals.push(f[k]); sets.push(`${col}=$${vals.length}`); }
  if (!sets.length) return;
  vals.push(id);
  await pool.query(`UPDATE players SET ${sets.join(',')} WHERE id=$${vals.length}`, vals);
}
async function deletePlayer(id) { if (pool) await pool.query('DELETE FROM players WHERE id=$1', [id]); }

async function updateRoom(room) {
  if (!pool) return;
  await pool.query(
    `UPDATE rooms SET room_name=$2, host_player_id=$3, max_players=$4, status=$5, settings=$6, updated_at=now() WHERE id=$1`,
    [room.id, room.name, room.hostId, room.maxPlayers, room.status, JSON.stringify(room.persistSettings())]
  );
}
async function deleteRoom(id) { if (pool) await pool.query('DELETE FROM rooms WHERE id=$1', [id]); }
async function roomCodeExists(code) {
  if (!pool) return false;
  const r = await pool.query('SELECT 1 FROM rooms WHERE room_code=$1', [code]);
  return r.rowCount > 0;
}

// ---- games -------------------------------------------------------------------------------------
async function saveGame(room, engineState) {
  if (!pool) return;
  const s = engineState;
  await tx(async (c) => {
    await c.query(
      `INSERT INTO games (id, room_id, status, current_turn_player_id, deck_state, discard_pile, engine_state, game_started_at, game_ended_at, winner_player_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8/1000.0),$9,$10)
       ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, current_turn_player_id=EXCLUDED.current_turn_player_id,
         deck_state=EXCLUDED.deck_state, discard_pile=EXCLUDED.discard_pile, engine_state=EXCLUDED.engine_state,
         game_ended_at=EXCLUDED.game_ended_at, winner_player_id=EXCLUDED.winner_player_id`,
      [s.id, room.id, s.status, s.turn ? s.turn.playerId : null, JSON.stringify(s.deck.map((x) => x.type)), JSON.stringify(s.discard.map((x) => x.type)),
        JSON.stringify(s), s.startedAt, s.endedAt ? new Date(s.endedAt) : null, s.winnerId]
    );
    for (const id of s.order) {
      const p = s.players[id];
      await c.query(
        `INSERT INTO game_players (game_id, player_id, hand_state, player_status, elimination_order) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (game_id, player_id) DO UPDATE SET hand_state=EXCLUDED.hand_state, player_status=EXCLUDED.player_status, elimination_order=EXCLUDED.elimination_order`,
        [s.id, id, JSON.stringify(p.hand.map((x) => x.type)), p.alive ? (p.connected ? 'playing' : 'disconnected') : 'eliminated', p.eliminationOrder]
      );
    }
  });
}

async function saveHistory(summary) {
  if (!pool) return;
  await pool.query(
    `INSERT INTO game_history (game_id, winner_player_id, game_duration, result_data)
     SELECT $1::uuid, $2::uuid, $3::int, $4::jsonb WHERE NOT EXISTS (SELECT 1 FROM game_history WHERE game_id=$1)`,
    [summary.gameId, summary.winnerId, Math.min(2147483647, Math.round(summary.durationMs)), JSON.stringify(summary)]
  );
}

async function listHistory(limit = 30) {
  if (!pool) return [];
  const { rows } = await pool.query(
    `SELECT id, game_id, winner_player_id, game_duration, result_data, created_at FROM game_history ORDER BY created_at DESC LIMIT $1`,
    [Math.max(1, Math.min(100, limit))]
  );
  return rows;
}

// ---- recovery ----------------------------------------------------------------------------------
async function loadRecoverable() {
  if (!pool) return [];
  const { rows: rooms } = await pool.query(
    `SELECT * FROM rooms WHERE status IN ('waiting','playing','ended') AND updated_at > now() - ($1 || ' hours')::interval`,
    [String(config.DB_RETENTION_HOURS)]
  );
  const out = [];
  for (const r of rooms) {
    const { rows: players } = await pool.query('SELECT * FROM players WHERE room_id=$1 ORDER BY joined_at', [r.id]);
    const { rows: games } = await pool.query(`SELECT engine_state FROM games WHERE room_id=$1 ORDER BY game_started_at DESC LIMIT 1`, [r.id]);
    out.push({ room: r, players, engineState: games[0] ? games[0].engine_state : null });
  }
  return out;
}

async function loadRoomByCode(code) {
  if (!pool) return null;
  const { rows } = await pool.query('SELECT * FROM rooms WHERE room_code=$1', [code]);
  if (!rows[0]) return null;
  const r = rows[0];
  const { rows: players } = await pool.query('SELECT * FROM players WHERE room_id=$1 ORDER BY joined_at', [r.id]);
  const { rows: games } = await pool.query(`SELECT engine_state FROM games WHERE room_id=$1 ORDER BY game_started_at DESC LIMIT 1`, [r.id]);
  return { room: r, players, engineState: games[0] ? games[0].engine_state : null };
}

async function purgeOld() {
  if (!pool) return 0;
  const r = await pool.query(`DELETE FROM rooms WHERE updated_at < now() - ($1 || ' hours')::interval`, [String(config.DB_RETENTION_HOURS)]);
  return r.rowCount;
}

async function close() { if (pool) { const p = pool; pool = null; await p.end(); } }

module.exports = {
  init, migrate, enabled, tx, ping, close, insertRoomWithHost, insertPlayerLocked, updatePlayer, deletePlayer,
  updateRoom, deleteRoom, roomCodeExists, saveGame, saveHistory, listHistory, loadRecoverable, loadRoomByCode, purgeOld,
};
