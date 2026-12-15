'use strict';
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { config, validate } = require('./config');
const repo = require('./database/repo');
const { RoomManager } = require('./rooms/roomManager');
const { registerSockets } = require('./socket');
const { buildRouter } = require('./routes');
const { makeOriginCheck, securityHeaders, errorHandler } = require('./middleware');

/**
 * Boots the backend. `embedded:true` is used by the all-in-one sandbox preview (the Next.js
 * server starts the backend on a loopback port and proxies to it). Normal deployments just run
 * `npm start` which calls start() with env configuration.
 */
async function start(opts = {}) {
  const embedded = !!opts.embedded;
  const port = opts.port || config.PORT;
  const problems = validate();
  if (problems.length && !embedded) { problems.forEach((p) => console.error('[config]', p)); throw new Error('Invalid configuration'); }
  if (embedded && !config.SESSION_SECRET) {
    // sandbox preview: derive a STABLE secret so saved sessions survive restarts
    config.SESSION_SECRET = require('crypto').createHash('sha256').update('ek-embedded:' + (config.DATABASE_URL || 'local')).digest('hex');
  }

  repo.init();
  if (repo.enabled()) await repo.migrate();
  const manager = new RoomManager({ repo, config });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const originCheck = makeOriginCheck(embedded);
  app.use(securityHeaders);
  app.use(cors({ origin: originCheck, credentials: false }));
  app.use(express.json({ limit: '50kb' }));

  app.get('/health', async (req, res) => {
    try { await repo.ping(); res.json({ ok: true, uptime: Math.round(process.uptime()), db: repo.enabled(), ...manager.stats }); }
    catch (e) { res.status(503).json({ ok: false, error: 'database unavailable' }); }
  });
  app.get('/', (req, res) => res.json({ name: 'Exploding Kittens – Party Edition API', ok: true }));
  app.use('/api', buildRouter(manager));
  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: originCheck },
    pingInterval: 20000, pingTimeout: 25000,
    maxHttpBufferSize: 20_000, // payloads are tiny; reject anything large
    connectionStateRecovery: undefined,
  });
  registerSockets(io, manager);

  if (repo.enabled()) {
    try {
      const n = await manager.recoverAll();
      if (n) console.log(`[recovery] restored ${n} room(s) from PostgreSQL`);
      await repo.purgeOld();
    } catch (e) { console.error('[recovery] failed', e.message); }
  }
  const janitor = setInterval(() => { repo.purgeOld().catch(() => {}); }, 60 * 60 * 1000);
  janitor.unref();

  await new Promise((resolve) => server.listen(port, '0.0.0.0', resolve));
  // Render's free tier sleeps after ~15 min without inbound traffic. While a game is being played, ping ourselves so
  // it stays awake; with no live game we stop, so the free instance hours are not wasted.
  if (process.env.RENDER_EXTERNAL_URL && process.env.KEEP_ALIVE !== '0' && typeof fetch === 'function') {
    const url = process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '') + '/health';
    setInterval(() => { if (manager.hasLiveGames()) fetch(url).catch(() => {}); }, 9 * 60 * 1000).unref();
  }
  console.log(`[server] listening on :${port} (${config.NODE_ENV}${embedded ? ', embedded' : ''})`);

  let closing = false;
  async function shutdown(signal) {
    if (closing) return;
    closing = true;
    console.log(`[server] ${signal} received – shutting down gracefully`);
    try {
      manager.shutdown();
      io.close();
      await manager.flushAll();
      await new Promise((r) => server.close(r));
      await repo.close();
    } catch (e) { console.error('[server] shutdown error', e.message); }
    if (!embedded) process.exit(0);
  }
  if (!embedded) {
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
  }
  return { app, server, io, manager, shutdown, port };
}

module.exports = { start };
