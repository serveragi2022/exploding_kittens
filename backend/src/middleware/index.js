'use strict';
const { config, allowedOrigins } = require('../config');
const { WindowLimiter, clientIp } = require('../utils/security');

/** CORS origin checker shared by Express and Socket.IO. */
function makeOriginCheck(embedded) {
  const list = allowedOrigins();
  return (origin, cb) => {
    // same-origin / non-browser requests have no Origin header
    if (!origin) return cb(null, true);
    // dev & embedded preview (backend reachable only through the frontend proxy) accept any origin
    if (embedded || (!config.isProd && list.length === 0)) return cb(null, true);
    if (list.includes(origin.replace(/\/$/, ''))) return cb(null, true);
    if (!config.isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
    return cb(null, false);
  };
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}

const httpLimiter = new WindowLimiter(180, 60_000);
function rateLimit(req, res, next) {
  if (!httpLimiter.hit(clientIp(req))) return res.status(429).json({ error: 'Too many requests' });
  next();
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  console.error('[http]', err && err.message);
  res.status(err.status || 500).json({ error: config.isProd ? 'Internal server error' : String(err.message) });
}

module.exports = { makeOriginCheck, securityHeaders, rateLimit, errorHandler };
