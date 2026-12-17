'use strict';
const { AppError, Bucket, WindowLimiter, clientIp, normalizeCode } = require('../utils/security');

const GAME_EVENTS = ['play_card', 'draw_card', 'use_defuse', 'insert_explosion', 'choose_target', 'choose_card', 'nope_action', 'arrange_hand'];

/**
 * Registers all Socket.IO events.
 * Session model: create_room / join_room return a secret session token (stored hashed server-side).
 * Every later event is bound to socket.data.playerId which is only set after a valid join or
 * reconnect_player (token check). Payloads are never trusted: the manager whitelists fields.
 */
function registerSockets(io, manager) {
  manager.bindIo(io);
  const createLimit = new WindowLimiter(8, 60_000);
  const joinLimit = new WindowLimiter(30, 60_000);
  const reconnectLimit = new WindowLimiter(60, 60_000);

  io.on('connection', (socket) => {
    socket.data = { playerId: null, roomCode: null };
    const bucket = new Bucket(40, 15); // burst 40, 15 events/s sustained
    const ip = clientIp({ headers: socket.handshake.headers, socket: { remoteAddress: socket.handshake.address } });

    const on = (event, handler, { session = true, limiter } = {}) => {
      socket.on(event, async (payload, cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          if (!bucket.take()) throw new AppError('RATE_LIMIT', 'Slow down a little!');
          if (limiter && !limiter.hit(ip)) throw new AppError('RATE_LIMIT', 'Too many attempts. Please wait a minute.');
          if (payload !== undefined && payload !== null && typeof payload !== 'object') throw new AppError('BAD_PAYLOAD', 'Invalid request.');
          const data = payload || {};
          let room = null;
          if (session) {
            if (!socket.data.playerId) throw new AppError('NO_SESSION', 'You are not in a room.');
            room = manager.requireRoom(socket);
            manager.requirePlayer(room, socket.data.playerId);
          }
          const result = (await handler(data, room)) || {};
          ack({ ok: true, ...result });
        } catch (e) {
          const known = e instanceof AppError;
          if (!known) console.error(`[socket:${event}]`, e);
          const code = known ? e.code : 'INTERNAL';
          const message = known ? e.message : 'Something went wrong on the server.';
          socket.emit('error_message', { code, message, event });
          ack({ ok: false, code, error: message });
        }
      });
    };

    on('create_room', async (d) => {
      const { room, player, token } = await manager.createRoom(d);
      manager.attachSocket(room, player, socket);
      const view = manager.roomView(room);
      socket.emit('room_created', { roomCode: room.code, playerId: player.id });
      return { roomCode: room.code, playerId: player.id, token, room: view };
    }, { session: false, limiter: createLimit });

    on('join_room', async (d) => {
      const { room, player, token } = await manager.joinRoom(d);
      manager.attachSocket(room, player, socket);
      manager.emitRoom(room, 'player_joined', { playerId: player.id, nickname: player.nickname, avatar: player.avatar });
      manager.broadcastRoom(room);
      return { roomCode: room.code, playerId: player.id, token, room: manager.roomView(room) };
    }, { session: false, limiter: joinLimit });

    on('reconnect_player', async (d) => {
      const { room, player } = await manager.reconnect({ roomCode: normalizeCode(d.roomCode), token: typeof d.token === 'string' ? d.token : '' }, socket);
      return {
        roomCode: room.code, playerId: player.id, room: manager.roomView(room),
        game: room.game ? require('../game/engine').viewFor(room.game, player.id) : null,
      };
    }, { session: false, limiter: reconnectLimit });

    on('leave_room', async (d, room) => { await manager.leave(room, socket.data.playerId, socket); });
    on('player_ready', (d, room) => { manager.setReady(room, socket.data.playerId, d.ready === true); });
    on('change_avatar', (d, room) => { manager.changeAvatar(room, socket.data.playerId, String(d.avatar || '')); });
    on('update_settings', async (d, room) => { await manager.updateSettings(room, socket.data.playerId, d); });
    on('kick_player', async (d, room) => { await manager.kick(room, socket.data.playerId, String(d.playerId || '')); });
    on('start_game', async (d, room) => { await manager.startGame(room, socket.data.playerId); });
    on('return_to_lobby', async (d, room) => { await manager.returnToLobby(room, socket.data.playerId); });

    on('watch_room', async (d) => manager.watchRoom({ roomCode: normalizeCode(d.roomCode), password: d.password }, socket), { session: false, limiter: joinLimit });
    on('chat', async (d, room) => { manager.sendChat(room, socket.data.playerId, d); });
    on('voice_join', async (d, room) => { manager.voiceJoin(room, socket.data.playerId); });
    on('voice_leave', async (d, room) => { manager.voiceLeave(room, socket.data.playerId); });
    on('voice_signal', async (d, room) => { manager.voiceSignal(room, socket.data.playerId, d); });
    on('add_bot', async (d, room) => { await manager.addBot(room, socket.data.playerId, String((d && d.level) || 'normal')); });
    on('rematch', async (d, room) => { await manager.rematch(room, socket.data.playerId); });
    on('vote_remove', async (d, room) => { await manager.voteRemove(room, socket.data.playerId, String((d && d.playerId) || '')); });
    on('pause_game', async (d, room) => { manager.pauseGame(room, socket.data.playerId, true); });
    on('resume_game', async (d, room) => { manager.pauseGame(room, socket.data.playerId, false); });

    const EMOTES = new Set(['Nice!', 'Nooo!', 'Hehe', 'Oops', 'Hurry up!', 'GG']);
    let lastEmote = 0;
    on('emote', async (d, room) => {
      const text = String((d && d.emote) || '');
      if (!EMOTES.has(text)) return { ok: false };
      const now = Date.now();
      if (now - lastEmote < 1500) return { ok: false };
      lastEmote = now;
      manager.emitRoom(room, 'emote', { playerId: socket.data.playerId, emote: text });
      return { ok: true };
    });

    for (const ev of GAME_EVENTS) {
      on(ev, (d, room) => manager.gameAction(room, socket.data.playerId, { ...d, type: ev }));
    }

    socket.on('disconnect', () => manager.onSocketClosed(socket));
  });
}

module.exports = { registerSockets };
