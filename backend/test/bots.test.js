'use strict';
const test = require('node:test');
const { assert, engine, newGame } = require('./helpers');
const bot = require('../src/game/bot');

function playBots(n, editions = {}, levels = ['normal']) {
  const s = newGame(n, editions);
  s.rules.promptMs = 60000;
  let now = 1000, steps = 0, plays = {};
  while (s.status === 'active' && steps++ < 6000) {
    now += 50;
    if (s.window) {
      // bots may Nope; every nope re-opens the window, so cap the number of attempts per window
      let tries = 0, noped = true;
      while (noped && tries++ < 6) {
        noped = false;
        s.order.forEach((id, i) => { if (!noped && bot.shouldNope(s, id, levels[i % levels.length])) noped = engine.act(s, id, { type: 'nope_action' }, now).ok; });
      }
      engine.tick(s, s.window.expiresAt + 1); now = s.clock; continue;
    }
    if (s.prompt) {
      const mode = s.prompt.type === 'explosion' ? bot.explosionMode(engine.viewFor(s, s.prompt.playerId).prompt.options, Object.values(s.players).filter((x) => x.alive).length) : null;
      if (mode) { const r = engine.act(s, s.prompt.playerId, { type: 'use_defuse', mode }, now); if (!r.ok) engine.autoResolve(s, now); } else assert.ok(engine.autoResolve(s, now));
      continue;
    }
    const id = s.turn.playerId, key = id + ':' + s.players[id].stats.drawn;
    plays[key] = plays[key] || 0;
    const a = bot.decide(s, id, Math.random, plays[key], levels[s.order.indexOf(id) % levels.length]);
    let r = { ok: false };
    if (a) { plays[key]++; r = engine.act(s, id, a, now); }
    if (!r.ok) r = engine.act(s, id, { type: 'draw_card' }, now);
    assert.ok(r.ok, 'a draw must always be possible: ' + r.error);
  }
  return s;
}

test('bots play complete games to a single winner (2–8 players, several expansions)', () => {
  for (const n of [2, 3, 5, 8]) {
    for (let i = 0; i < 6; i++) {
      const s = playBots(n, i % 2 ? { imploding: true, streaking: true, barking: true, zombie: true } : {}, [['easy', 'normal', 'smart'], ['smart'], ['normal', 'smart']][i % 3]);
      assert.equal(s.status, 'ended', `${n} players game ${i} should finish`);
      assert.equal(Object.values(s.players).filter((p) => p.alive).length, 1);
    }
  }
});

