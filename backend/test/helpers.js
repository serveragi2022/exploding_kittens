'use strict';
const assert = require('node:assert/strict');
const engine = require('../src/game/engine');
const { buildDeckPlan } = require('../src/game/deck');

const { testing } = engine;

function newGame(n = 3, editions = {}, extra = {}) {
  const plan = buildDeckPlan({ editions, ...extra }, n);
  assert.ok(plan.ok, 'plan should be valid: ' + plan.errors.join(' | '));
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, avatar: 'cat' }));
  const s = engine.createGame({ gameId: 'g1', roomId: 'r1', players, plan, rules: { windowMs: 1000, turnMs: 0 }, startIndex: 0 });
  return s;
}

/** Remove Nope cards from the game so windows resolve immediately. */
function noNopes(s) {
  for (const p of Object.values(s.players)) p.hand = p.hand.filter((c) => c.type !== 'nope');
  s.deck = s.deck.filter((c) => c.type !== 'nope');
  return s;
}
const hand = (s, pid, types) => testing.setHand(s, pid, types);
const deck = (s, types) => testing.setDeck(s, types);
const give = (s, pid, types) => s.players[pid].hand.push(...types.map((t) => testing.mk(s, t)));
const types = (s, pid) => s.players[pid].hand.map((c) => c.type);
function ids(s, pid, list) {
  const used = new Set();
  return list.map((t) => {
    const c = s.players[pid].hand.find((x) => x.type === t && !used.has(x.id));
    if (!c) throw new Error(`${pid} has no ${t}`);
    used.add(c.id);
    return c.id;
  });
}
const play = (s, pid, list, extra = {}) => engine.act(s, pid, { type: 'play_card', cardIds: ids(s, pid, list), ...extra });
const draw = (s, pid) => engine.act(s, pid, { type: 'draw_card' });
const ok = (r) => { assert.equal(r.ok, true, r.error); return r; };
const turn = (s) => s.turn.playerId;

module.exports = { assert, engine, testing, newGame, noNopes, hand, deck, give, types, ids, play, draw, ok, turn };
