'use strict';
/** In-memory room model (the durable copy lives in PostgreSQL – see database/repo.js). */
class Room {
  constructor(o) {
    this.id = o.id; this.code = o.code; this.name = o.name; this.maxPlayers = o.maxPlayers;
    this.isPublic = !!o.isPublic; this.passwordHash = o.passwordHash || null;
    this.settings = o.settings; this.status = o.status || 'waiting';
    this.hostId = o.hostId || null;
    this.players = new Map();
    this.game = null;
    this.seen = new Map(); // playerId -> Set(actionId)
    this.timers = { tick: null, host: null, persist: null, idle: null, lobby: new Map() };
    this.lastActivity = Date.now();
    this.createdAt = o.createdAt || Date.now();
  }
  persistSettings() { return { game: this.settings, isPublic: this.isPublic, passwordHash: this.passwordHash }; }
}

module.exports = { Room };
