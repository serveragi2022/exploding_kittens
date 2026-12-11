'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDeckPlan, CARD_EXPANSIONS } = require('../src/game/deck');
const { CARDS, EDITIONS } = require('../src/game/cards');

const allTypes = (plan) => new Set([...Object.keys(plan.pool), 'exploding_kitten', 'defuse']);

test('every card in the registry has a description and every edition card exists', () => {
  for (const ed of Object.values(EDITIONS)) for (const t of Object.keys(ed.cards)) assert.ok(CARDS[t], `${ed.id}:${t}`);
  for (const c of Object.values(CARDS)) assert.ok(c.desc && c.name);
});

test('original 2-player deck follows the official setup', () => {
  const p = buildDeckPlan({}, 2);
  assert.ok(p.ok);
  assert.equal(p.ek, 1);
  assert.equal(p.handSize, 7);
  assert.equal(p.deckDefuse, 2);
  assert.equal(p.summary.explosionCards, 1);
});

test('5 players: 4 kittens, spare defuses keep pace (one per two kittens), 7-card hands', () => {
  const p = buildDeckPlan({}, 5);
  assert.equal(p.ek, 4);
  assert.equal(p.deckDefuse, 2);
  assert.equal(p.handSize, 7);
  assert.equal(p.summary.houseRules, false);
});

test('chaos level changes spare defuses and kittens; danger stays steady as players grow', () => {
  assert.equal(buildDeckPlan({ chaos: 'chill' }, 8).deckDefuse, 7);
  assert.equal(buildDeckPlan({ chaos: 'spicy' }, 8).ek, 8);
  for (const n of [4, 6, 8, 10, 12, 15]) {
    const d = buildDeckPlan({}, n).summary.dangerPct;
    assert.ok(d >= 10 && d <= 17, `${n} players: ${d}%`);
    assert.equal(buildDeckPlan({}, n).handSize, 7);
  }
});

test('15-player house rules deck is valid and flagged as non-official', () => {
  const p = buildDeckPlan({}, 15);
  assert.ok(p.ok, p.errors.join());
  assert.equal(p.ek, 14);
  assert.ok(p.summary.houseRules);
  assert.ok(p.defuseTotal >= 15);
  assert.ok(p.warnings.some((w) => /NOT an official/.test(w)));
  assert.ok(p.summary.drawPileAtStart > 14);
});

test('every player count 2..15 produces a valid deck; 1 and 16 are rejected', () => {
  for (let n = 2; n <= 15; n++) assert.ok(buildDeckPlan({}, n).ok, `n=${n}`);
  assert.equal(buildDeckPlan({}, 1).ok, false);
  assert.equal(buildDeckPlan({}, 16).ok, false);
});

for (const id of CARD_EXPANSIONS) {
  test(`expansion toggle: ${id} adds its cards and ONLY its cards`, () => {
    const on = buildDeckPlan({ editions: { [id]: true } }, 4);
    assert.ok(on.ok, on.errors.join());
    const have = allTypes(on);
    const expected = new Set(['exploding_kitten', 'defuse']);
    for (const ed of ['original', id]) for (const t of Object.keys(EDITIONS[ed].cards)) {
      if (!['godcat', 'devilcat', 'imploding_kitten'].includes(t)) expected.add(t);
    }
    for (const t of have) assert.ok(expected.has(t), `unexpected ${t}`);
    for (const t of Object.keys(EDITIONS[id].cards)) {
      if (['godcat', 'devilcat', 'imploding_kitten'].includes(t)) continue;
      assert.ok(have.has(t), `${id} missing ${t}`);
    }
    const off = buildDeckPlan({}, 4);
    for (const t of Object.keys(EDITIONS[id].cards)) {
      if (EDITIONS.original.cards[t]) continue;
      assert.ok(!allTypes(off).has(t), `disabled ${id} still has ${t}`);
    }
  });
}

test('streaking kitten adds one extra kitten; imploding replaces one exploding kitten', () => {
  assert.equal(buildDeckPlan({ editions: { streaking: true } }, 4).ek, 4);
  const imp = buildDeckPlan({ editions: { imploding: true } }, 4);
  assert.equal(imp.ek, 2); assert.equal(imp.imploding, 1);
  const both = buildDeckPlan({ editions: { imploding: true, streaking: true } }, 4);
  assert.equal(both.ek + both.imploding, 4);
  assert.ok(both.warnings.some((w) => /Imploding/.test(w)));
});

test('good vs evil keeps godcat/devilcat on the playmat, never in the pool', () => {
  const p = buildDeckPlan({ editions: { goodvsevil: true } }, 4);
  assert.ok(p.playmat);
  assert.equal(p.pool.godcat, undefined);
  assert.equal(p.pool.devilcat, undefined);
  assert.ok(p.pool.armageddon > 0);
});

test('all expansions at once remain valid with warnings', () => {
  const editions = Object.fromEntries(CARD_EXPANSIONS.map((e) => [e, true]));
  for (const n of [2, 6, 15]) {
    const p = buildDeckPlan({ editions }, n);
    assert.ok(p.ok, p.errors.join());
    assert.ok(p.warnings.length > 0);
  }
});

test('recipe mode needs Recipes for Disaster; recipes change composition', () => {
  assert.equal(buildDeckPlan({ deckMode: 'recipe', recipe: 'attack' }, 4).ok, false);
  const base = buildDeckPlan({ editions: { recipes: true }, deckMode: 'recipe', recipe: 'classic' }, 4);
  const atk = buildDeckPlan({ editions: { recipes: true }, deckMode: 'recipe', recipe: 'attack' }, 4);
  const def = buildDeckPlan({ editions: { recipes: true }, deckMode: 'recipe', recipe: 'defense' }, 4);
  const fut = buildDeckPlan({ editions: { recipes: true }, deckMode: 'recipe', recipe: 'future' }, 4);
  assert.ok(atk.ok && def.ok && fut.ok);
  assert.ok(atk.pool.attack > base.pool.attack);
  assert.ok(def.pool.skip > base.pool.skip);
  assert.ok(def.defuseTotal > base.defuseTotal);
  assert.ok(fut.pool.see_future > base.pool.see_future);
});

test('custom deck rejects cards from disabled expansions and empty decks', () => {
  const bad = buildDeckPlan({ deckMode: 'custom', customCards: { zombie_kitten: 3, attack: 5, skip: 5, tacocat: 20, nope: 5 } }, 3);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => /disabled expansion/.test(e)));
  assert.equal(buildDeckPlan({ deckMode: 'custom', customCards: {} }, 3).ok, false);
  const good = buildDeckPlan({ deckMode: 'custom', customCards: { attack: 6, skip: 6, tacocat: 8, nope: 5, favor: 4, shuffle: 4 } }, 3);
  assert.ok(good.ok, good.errors.join());
  assert.equal(good.pool.attack, 6);
});

test('too small custom deck is rejected (prevents deck exhaustion)', () => {
  const p = buildDeckPlan({ deckMode: 'custom', customCards: { attack: 2, skip: 2 } }, 6);
  assert.equal(p.ok, false);
  assert.ok(p.errors.some((e) => /Not enough/.test(e)));
});

test('random modes always give valid decks', () => {
  for (let i = 0; i < 25; i++) {
    const a = buildDeckPlan({ deckMode: 'random_mix' }, 4);
    assert.ok(a.ok, a.errors.join());
    const b = buildDeckPlan({ deckMode: 'random', editions: { party: true, barking: true } }, 5);
    assert.ok(b.ok, b.errors.join());
  }
});

test('NSFW requires adult confirmation', () => {
  assert.equal(buildDeckPlan({ editions: { nsfw: true } }, 3).ok, false);
  assert.ok(buildDeckPlan({ editions: { nsfw: true }, adultConfirmed: true }, 3).ok);
});
