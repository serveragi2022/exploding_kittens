'use strict';
const path = require('path');
try {
  // Optional: load backend/.env for local development (Render injects real env vars)
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
} catch (_) { /* dotenv is optional */ }

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';

const config = {
  NODE_ENV,
  isProd,
  PORT: num(process.env.PORT, 10000),
  DATABASE_URL: process.env.DATABASE_URL || '',
  PG_POOL_MAX: num(process.env.PG_POOL_MAX, 5), // Render free Postgres allows few connections
  FRONTEND_URL: (process.env.FRONTEND_URL || '').trim(),
  // Used to HMAC session tokens. MUST be set in production.
  SESSION_SECRET: process.env.SESSION_SECRET || (isProd ? '' : 'dev-only-insecure-secret-change-me'),
  // gameplay / reconnection tuning
  NOPE_WINDOW_MS: num(process.env.NOPE_WINDOW_MS, 4000),
  RECONNECT_GRACE_MS: num(process.env.RECONNECT_GRACE_MS, 20000), // before a disconnected player is auto-played
  HOST_GRACE_MS: num(process.env.HOST_GRACE_MS, 30000), // before host is transferred
  LOBBY_REMOVE_MS: num(process.env.LOBBY_REMOVE_MS, 60000), // disconnected lobby players free their seat
  ROOM_IDLE_UNLOAD_MS: num(process.env.ROOM_IDLE_UNLOAD_MS, 30 * 60 * 1000),
  DB_RETENTION_HOURS: num(process.env.DB_RETENTION_HOURS, 72),
  PERSIST_DEBOUNCE_MS: num(process.env.PERSIST_DEBOUNCE_MS, 400),
};

function validate() {
  const problems = [];
  if (isProd && (!config.SESSION_SECRET || config.SESSION_SECRET.length < 16)) problems.push('SESSION_SECRET must be set (16+ chars) in production');
  if (isProd && !config.FRONTEND_URL) problems.push('FRONTEND_URL must be set in production (CORS allow-list)');
  return problems;
}

/** Comma separated FRONTEND_URL list -> allowed origins */
function allowedOrigins() {
  return config.FRONTEND_URL.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
}

module.exports = { config, validate, allowedOrigins };
