'use strict';
const crypto = require('crypto');
const { config } = require('../config');

class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const AVATARS = ['cat', 'paw', 'dog', 'bird', 'fish', 'rabbit', 'squirrel', 'turtle', 'rat', 'snail', 'bug', 'feather', 'egg', 'origami', 'ghost', 'bot'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode() {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return c;
}
const normalizeCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** Strip control chars + angle brackets/backticks, collapse whitespace, clamp length. */
function cleanText(v, max) {
  return String(v == null ? '' : v)
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function newToken() { return crypto.randomBytes(32).toString('base64url'); }
function hashToken(token) {
  return crypto.createHmac('sha256', config.SESSION_SECRET).update(String(token)).digest('hex');
}
function tokenMatches(token, hash) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100 || !hash) return false;
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `${salt}:${h}`;
}
function checkPassword(pw, stored) {
  if (!stored) return true;
  const [salt, h] = stored.split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(crypto.scryptSync(String(pw || ''), salt, 32).toString('hex'), 'hex');
  const b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Token bucket: capacity tokens, refilled at `perSec`. */
class Bucket {
  constructor(capacity, perSec) { this.cap = capacity; this.perSec = perSec; this.tokens = capacity; this.t = Date.now(); }
  take() {
    const now = Date.now();
    this.tokens = Math.min(this.cap, this.tokens + ((now - this.t) / 1000) * this.perSec);
    this.t = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Fixed-window counter keyed by string (IP etc.), self-cleaning. */
class WindowLimiter {
  constructor(max, windowMs) { this.max = max; this.windowMs = windowMs; this.hits = new Map(); }
  hit(key) {
    const now = Date.now();
    let e = this.hits.get(key);
    if (!e || now - e.start > this.windowMs) { e = { start: now, n: 0 }; this.hits.set(key, e); }
    e.n++;
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (now - v.start > this.windowMs) this.hits.delete(k);
    return e.n <= this.max;
  }
}

function clientIp(req) {
  const xf = req.headers && req.headers['x-forwarded-for'];
  if (xf) return String(xf).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || (req.address) || 'unknown';
}

module.exports = {
  AppError, AVATARS, generateCode, normalizeCode, cleanText, newToken, hashToken, tokenMatches,
  hashPassword, checkPassword, Bucket, WindowLimiter, clientIp,
};
