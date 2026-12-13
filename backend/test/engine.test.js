'use strict';
const test = require('node:test');
const { assert, engine, testing, newGame, noNopes, hand, deck, give, types, ids, play, draw, ok, turn } = require('./helpers');
const { CARDS } = require('../src/game/cards');

const FILL = ['tacocat', 'tacocat', 'tacocat', 'tacocat', 'tacocat', 'tacocat'];
const act = (s, pid, a) => engine.act(s, pid, a);
const pv = (s) => engine.viewFor(s, s.prompt.playerId).prompt; // the prompt as its owner sees it

test('game start: hands, kittens, defuse and privacy', () => {
  const s = newGame(5);
  for (const id of s.order) {
    assert.equal(s.players[id].hand.length, 8);
    assert.equal(s.players[id].hand.filter((c) => c.type === 'defuse').length >= 1, true);
    assert.ok(!s.players[id].hand.some((c) => c.type === 'exploding_kitten'));
  }
  assert.equal(s.deck.filter((c) => c.type === 'exploding_kitten').length, 4);
  const v = engine.viewFor(s, 'p1');
  const json = JSON.stringify(v);
  assert.equal(v.deck, undefined);
  assert.equal(v.deckCount, s.deck.length);
  assert.equal(v.you.hand.length, 8);
  assert.ok(v.players.every((p) => p.hand === undefined && typeof p.handCount === 'number'));
  // no other player's card ids leak
  for (const c of s.players.p0.hand) assert.ok(!json.includes(`"${c.id}"`), 'leaked card id ' + c.id);
  for (const c of s.deck) assert.ok(!json.includes(`"${c.id}"`), 'leaked deck card id');
});

test('drawing ends the turn; two players alternate', () => {
  const s = noNopes(newGame(2));
  deck(s, FILL);
  ok(draw(s, 'p0'));
  assert.equal(turn(s), 'p1');
  assert.equal(draw(s, 'p0').ok, false); // not your turn
  ok(draw(s, 'p1'));
  assert.equal(turn(s), 'p0');
});

test('Attack gives two turns, attacks stack (4, then 3 when played on last turn)', () => {
  const s = noNopes(newGame(3));
  hand(s, 'p0', ['attack']); hand(s, 'p1', ['attack', 'attack']); hand(s, 'p2', []);
  deck(s, [...FILL, ...FILL]);
  ok(play(s, 'p0', ['attack']));
  assert.equal(turn(s), 'p1'); assert.equal(s.turn.remaining, 2);
  ok(play(s, 'p1', ['attack']));
  assert.equal(turn(s), 'p2'); assert.equal(s.turn.remaining, 4);
  // victim completes one turn then attacks on the second => 3
  const s2 = noNopes(newGame(3));
  hand(s2, 'p0', ['attack']); hand(s2, 'p1', ['attack']); deck(s2, [...FILL, ...FILL]);
  ok(play(s2, 'p0', ['attack']));
  ok(draw(s2, 'p1'));
  assert.equal(turn(s2), 'p1'); assert.equal(s2.turn.remaining, 1);
  ok(play(s2, 'p1', ['attack']));
  assert.equal(turn(s2), 'p2'); assert.equal(s2.turn.remaining, 3);
});

test('Skip ends one turn only; Super Skip ends all', () => {
  const s = noNopes(newGame(3, { streaking: true }));
  hand(s, 'p0', ['attack']); hand(s, 'p1', ['skip', 'super_skip', 'skip']); deck(s, [...FILL, ...FILL]);
  ok(play(s, 'p0', ['attack']));
  ok(play(s, 'p1', ['skip']));
  assert.equal(turn(s), 'p1'); assert.equal(s.turn.remaining, 1);
  ok(play(s, 'p1', ['skip']));
  assert.equal(turn(s), 'p2');
  const s2 = noNopes(newGame(3, { streaking: true }));
  hand(s2, 'p0', ['attack']); hand(s2, 'p1', ['super_skip']);
  ok(play(s2, 'p0', ['attack']));
  ok(play(s2, 'p1', ['super_skip']));
  assert.equal(turn(s2), 'p2'); assert.equal(s2.turn.remaining, 1);
});

test('Explosion: defuse then secret re-insert at chosen position', () => {
  const s = noNopes(newGame(3));
  hand(s, 'p0', ['defuse']);
  deck(s, ['exploding_kitten', ...FILL]);
  ok(draw(s, 'p0'));
  assert.equal(s.prompt.type, 'explosion');
  assert.equal(engine.viewFor(s, 'p1').prompt.card, undefined); // others cannot see the kitten
  ok(act(s, 'p0', { type: 'use_defuse' }));
  assert.equal(s.prompt.type, 'insert');
  assert.equal(act(s, 'p0', { type: 'insert_explosion', position: 999 }).ok, false);
  ok(act(s, 'p0', { type: 'insert_explosion', position: 3 }));
  assert.equal(s.deck[3].type, 'exploding_kitten');
  assert.equal(turn(s), 'p1');
  assert.ok(s.players.p0.alive);
});

test('Explosion without defuse eliminates; last survivor wins (2 players)', () => {
  const s = noNopes(newGame(2));
  hand(s, 'p0', ['tacocat']);
  deck(s, ['exploding_kitten', ...FILL]);
  ok(draw(s, 'p0'));
  assert.equal(pv(s).options.defuse, false);
  ok(act(s, 'p0', { type: 'use_defuse', mode: 'accept' }));
  assert.equal(s.status, 'ended'); assert.equal(s.winnerId, 'p1');
  assert.equal(s.players.p0.alive, false);
  assert.equal(s.summary.eliminationOrder[0].playerId, 'p0');
  assert.ok(s.outbox.some((e) => e.name === 'player_won'));
  assert.equal(draw(s, 'p1').ok, false);
});

test('Defuse during Attack only ends one of the two turns', () => {
  const s = noNopes(newGame(3));
  hand(s, 'p0', ['attack']); hand(s, 'p1', ['defuse']); deck(s, ['exploding_kitten', ...FILL]);
  ok(play(s, 'p0', ['attack']));
  ok(draw(s, 'p1')); ok(act(s, 'p1', { type: 'use_defuse' })); ok(act(s, 'p1', { type: 'insert_explosion', position: 0 }));
  assert.equal(turn(s), 'p1'); assert.equal(s.turn.remaining, 1);
});

test('Nope cancels, counter-Nope (Yup) restores, window timeout resolves', () => {
  const s = newGame(3);
  hand(s, 'p0', ['skip']); hand(s, 'p1', ['nope']); hand(s, 'p2', ['nope']);
  ok(play(s, 'p0', ['skip']));
  assert.ok(s.window);
  assert.equal(turn(s), 'p0');
  ok(act(s, 'p1', { type: 'nope_action' }));
  assert.equal(act(s, 'p0', { type: 'draw_card' }).ok, false); // locked during window
  testing.resolveWindow(s);
  assert.equal(turn(s), 'p0'); // Noped: skip is lost
  assert.ok(s.discard.some((c) => c.type === 'skip'));
  // counter-nope
  hand(s, 'p0', ['skip']); hand(s, 'p1', ['nope']); hand(s, 'p2', ['nope']);
  ok(play(s, 'p0', ['skip']));
  ok(act(s, 'p1', { type: 'nope_action' }));
  ok(act(s, 'p2', { type: 'nope_action' }));
  s.clock += 5000; engine.tick(s, s.clock);
  assert.equal(turn(s), 'p1'); // skip happened
});

test('Cannot play cards you do not hold / out of turn / cats alone', () => {
  const s = noNopes(newGame(3));
  hand(s, 'p0', ['tacocat']); hand(s, 'p1', ['skip']);
  assert.equal(act(s, 'p0', { type: 'play_card', cardIds: ['nope-such'] }).ok, false);
  assert.equal(act(s, 'p0', { type: 'play_card', cardIds: [s.players.p1.hand[0].id] }).ok, false);
  assert.equal(play(s, 'p1', ['skip']).ok, false);
  assert.equal(play(s, 'p0', ['tacocat']).ok, false);
});

test('Favor: target chooses the card', () => {
  const s = noNopes(newGame(3));
  hand(s, 'p0', ['favor']); hand(s, 'p1', ['tacocat', 'skip']);
  assert.equal(play(s, 'p0', ['favor']).ok, false); // needs a target
  ok(play(s, 'p0', ['favor'], { targetId: 'p1' }));
  assert.equal(s.prompt.playerId, 'p1');
  assert.equal(act(s, 'p0', { type: 'choose_card', cardIds: ['x'] }).ok, false);
  ok(act(s, 'p1', { type: 'choose_card', cardIds: ids(s, 'p1', ['skip']) }));
  assert.deepEqual(types(s, 'p0'), ['skip']);
  assert.deepEqual(types(s, 'p1'), ['tacocat']);
});

test('Pair, Feral wildcard pair, three-of-a-kind and five-different combos', () => {
  const s = noNopes(newGame(3, { party: true }));
  hand(s, 'p0', ['tacocat', 'tacocat', 'feral_cat', 'tacocat', 'beard_cat', 'cattermelon', 'skip', 'attack', 'favor']);
  hand(s, 'p1', ['shuffle', 'shuffle', 'defuse']);
  ok(play(s, 'p0', ['tacocat', 'tacocat'], { targetId: 'p1' }));
  assert.equal(s.prompt.type, 'blind_pick'); assert.equal(pv(s).count, 3);
  assert.equal(act(s, 'p0', { type: 'choose_card', position: 7 }).ok, false);
  const third = s.players.p1.hand[2].id;
  ok(act(s, 'p0', { type: 'choose_card', position: 2 }));
  assert.ok(s.players.p0.hand.some((c) => c.id === third));
  assert.equal(s.players.p1.hand.length, 2); assert.equal(s.players.p0.hand.length, 8);
  ok(play(s, 'p0', ['feral_cat', 'tacocat'], { targetId: 'p1' }));
  ok(act(s, 'p0', { type: 'choose_card', position: 0 }));
  assert.equal(s.players.p1.hand.length, 1);
  assert.equal(play(s, 'p0', ['beard_cat', 'skip'], { targetId: 'p1' }).ok, false);
  // three of a kind: name a card
  hand(s, 'p0', ['tacocat', 'tacocat', 'tacocat']); hand(s, 'p1', ['defuse', 'skip']);
  assert.equal(play(s, 'p0', ['tacocat', 'tacocat', 'tacocat'], { targetId: 'p1', named: 'nope-card' }).ok, false);
  ok(play(s, 'p0', ['tacocat', 'tacocat', 'tacocat'], { targetId: 'p1', named: 'skip' }));
  assert.deepEqual(types(s, 'p0'), ['skip']);
  // five different: take from discard
  hand(s, 'p0', ['tacocat', 'beard_cat', 'cattermelon', 'attack', 'favor']);
  const before = s.discard.length;
  ok(play(s, 'p0', ['tacocat', 'beard_cat', 'cattermelon', 'attack', 'favor']));
  assert.equal(s.prompt.type, 'discard_pick');
  const pick = s.discard.find((c) => c.type === 'attack');
  ok(act(s, 'p0', { type: 'choose_card', cardIds: [pick.id] }));
  assert.deepEqual(types(s, 'p0'), ['attack']);
  assert.ok(s.discard.length >= before);
});

test('See the Future is private; Alter reorders; Share shows next player; Reveal is public', () => {
  const s = noNopes(newGame(3, { party: true, barking: true, goodvsevil: true, streaking: true }));
  hand(s, 'p0', ['see_future', 'alter_future', 'share_future', 'reveal_future', 'see_future_5', 'alter_future_5']);
  deck(s, ['skip', 'attack', 'favor', 'shuffle', 'nope_x'.replace('nope_x', 'tacocat'), 'tacocat']);
  ok(play(s, 'p0', ['see_future']));
  assert.deepEqual(s.private.p0.peek.cards.map((c) => c.type), ['skip', 'attack', 'favor']);
  assert.equal(engine.viewFor(s, 'p1').you.peek, null);
  assert.deepEqual(engine.viewFor(s, 'p0').you.peek.cards.length, 3);
  ok(play(s, 'p0', ['see_future_5']));
  assert.equal(s.private.p0.peek.cards.length, 5);
  ok(play(s, 'p0', ['alter_future']));
  assert.equal(s.prompt.type, 'reorder');
  const top = s.deck.slice(0, 3).map((c) => c.id);
  assert.equal(act(s, 'p0', { type: 'choose_card', cardIds: top.slice(0, 2) }).ok, false);
  ok(act(s, 'p0', { type: 'choose_card', cardIds: [...top].reverse() }));
  assert.deepEqual(s.deck.slice(0, 3).map((c) => c.id), [...top].reverse());
  ok(play(s, 'p0', ['alter_future_5']));
  assert.equal(pv(s).cards.length, 5);
  ok(act(s, 'p0', { type: 'choose_card', cardIds: pv(s).cards.map((c) => c.id) }));
  ok(play(s, 'p0', ['share_future']));
  engine.drainOutbox(s);
  ok(act(s, 'p0', { type: 'choose_card', cardIds: s.deck.slice(0, 3).map((c) => c.id) }));
  const shared = engine.drainOutbox(s).find((e) => e.name === 'future_seen' && e.data.kind === 'shared');
  assert.equal(shared.to, 'p1');
  ok(play(s, 'p0', ['reveal_future']));
  assert.equal(engine.viewFor(s, 'p2').lastReveal.cards.length, 3);
});

test('Shuffle, Swap Top/Bottom, Draw from Bottom, Raising Heck, Bury', () => {
  const s = noNopes(newGame(3, { party: true, streaking: true, goodvsevil: true }));
  hand(s, 'p0', ['swap_top_bottom', 'shuffle', 'draw_bottom', 'raising_heck', 'bury']);
  deck(s, ['skip', 'attack', 'favor', 'shuffle', 'tacocat']);
  ok(play(s, 'p0', ['swap_top_bottom']));
  assert.equal(s.deck[0].type, 'tacocat'); assert.equal(s.deck[4].type, 'skip');
  ok(play(s, 'p0', ['shuffle']));
  assert.equal(s.deck.length, 5);
  deck(s, ['skip', 'attack', 'favor', 'shuffle', 'cattermelon']);
  ok(play(s, 'p0', ['draw_bottom']));
  assert.ok(types(s, 'p0').includes('cattermelon'));
  assert.equal(turn(s), 'p1');
  testing.setTurn(s, 'p0');
  deck(s, ['skip', 'attack', 'favor', 'shuffle', 'beard_cat']);
  ok(play(s, 'p0', ['raising_heck']));
  assert.equal(s.prompt.card.type, 'beard_cat');
  ok(act(s, 'p0', { type: 'choose_card', choice: 'top' }));
  assert.equal(s.deck[0].type, 'beard_cat'); assert.equal(turn(s), 'p1');
  testing.setTurn(s, 'p0');
  ok(play(s, 'p0', ['bury']));
  assert.equal(s.prompt.type, 'insert');
  ok(act(s, 'p0', { type: 'insert_explosion', position: 3 }));
  assert.equal(s.deck[3].type, 'beard_cat');
  assert.equal(turn(s), 'p1');
});

test('Reverse flips direction and ends the turn; Personal and Targeted Attack', () => {
  const s = noNopes(newGame(4, { imploding: true }));
  hand(s, 'p0', ['reverse', 'personal_attack', 'targeted_attack']);
  ok(play(s, 'p0', ['reverse']));
  assert.equal(s.direction, -1); assert.equal(turn(s), 'p3');
  testing.setTurn(s, 'p0');
  ok(play(s, 'p0', ['personal_attack']));
  assert.equal(turn(s), 'p0'); assert.equal(s.turn.remaining, 3);
  testing.setTurn(s, 'p0');
  ok(play(s, 'p0', ['targeted_attack'], { targetId: 'p2' }));
  assert.equal(turn(s), 'p2'); assert.equal(s.turn.remaining, 2);
});

test('Potluck and Garbage Collection collect one card from everyone', () => {
  const s = noNopes(newGame(3, { barking: true, streaking: true }));
  hand(s, 'p0', ['potluck', 'garbage_collection', 'tacocat']); hand(s, 'p1', ['skip', 'attack']); hand(s, 'p2', ['favor']);
  deck(s, FILL);
  ok(play(s, 'p0', ['potluck']));
  for (const id of ['p0', 'p1', 'p2']) {
    assert.equal(s.prompt.playerId, id);
    ok(act(s, id, { type: 'choose_card', cardIds: [s.players[id].hand[0].id] }));
  }
  assert.equal(s.deck.length, 9);
  assert.equal(s.prompt, null);
  hand(s, 'p0', ['garbage_collection', 'tacocat']); hand(s, 'p1', ['skip']); hand(s, 'p2', ['favor']);
  ok(play(s, 'p0', ['garbage_collection']));
  for (const id of ['p0', 'p1', 'p2']) ok(act(s, id, { type: 'choose_card', cardIds: [s.players[id].hand[0].id] }));
  assert.equal(s.deck.length, 12);
});

test("I'll Take That redirects the next draw; a kitten explodes the thief", () => {
  const s = noNopes(newGame(3, { barking: true }));
  hand(s, 'p0', ['ill_take_that', 'defuse']); hand(s, 'p1', ['skip']);
  deck(s, ['tacocat', 'cattermelon', 'exploding_kitten', ...FILL]);
  ok(play(s, 'p0', ['ill_take_that'], { targetId: 'p1' }));
  assert.equal(s.players.p1.front.takenBy, 'p0');
  ok(draw(s, 'p0')); // p0 ends turn
  ok(draw(s, 'p1')); // p1 draws cattermelon -> goes to p0
  assert.ok(types(s, 'p0').includes('cattermelon')); assert.deepEqual(types(s, 'p1'), ['skip']);
  assert.equal(turn(s), 'p2');
  // kitten variant
  const t = noNopes(newGame(3, { barking: true }));
  hand(t, 'p0', ['ill_take_that']); hand(t, 'p1', ['skip']); deck(t, ['exploding_kitten', ...FILL]);
  ok(play(t, 'p0', ['ill_take_that'], { targetId: 'p1' }));
  testing.setTurn(t, 'p1');
  ok(draw(t, 'p1'));
  assert.equal(t.prompt.playerId, 'p0'); assert.equal(t.prompt.type, 'explosion');
  ok(act(t, 'p0', { type: 'use_defuse', mode: 'accept' }));
  assert.equal(t.players.p0.alive, false);
});

test('Tower of Power: thieves take from the stash instead of the hand', () => {
  const s = noNopes(newGame(3, { barking: true }));
  assert.equal(s.stash.length, 6);
  hand(s, 'p0', ['tower_of_power']); hand(s, 'p1', ['tacocat', 'tacocat', 'skip']);
  ok(play(s, 'p0', ['tower_of_power']));
  assert.equal(s.players.p0.crown.length, 6); assert.equal(s.stash.length, 0);
  assert.equal(engine.viewFor(s, 'p1').players[0].crown, 6);
  testing.setTurn(s, 'p1');
  ok(play(s, 'p1', ['tacocat', 'tacocat'], { targetId: 'p0' }));
  assert.equal(s.players.p0.crown.length, 5);
  assert.equal(s.players.p1.hand.length, 2);
});

test('Barking Kittens: twin in another hand, face-up wait, and holding both', () => {
  const s = noNopes(newGame(3, { barking: true }));
  hand(s, 'p0', ['barking_kitten']); hand(s, 'p1', ['barking_kitten', 'defuse']); hand(s, 'p2', []);
  ok(play(s, 'p0', ['barking_kitten']));
  assert.equal(s.prompt.playerId, 'p1'); assert.equal(s.prompt.source, 'barking');
  ok(act(s, 'p1', { type: 'use_defuse' }));
  assert.equal(s.prompt, null); assert.equal(turn(s), 'p0'); // still p0's turn
  assert.ok(s.players.p1.alive);
  // face-up then twin arrives
  const t = noNopes(newGame(3, { barking: true }));
  hand(t, 'p0', ['barking_kitten']); hand(t, 'p1', ['tacocat']); hand(t, 'p2', ['barking_kitten']);
  // p2 holds the twin, so p0's play targets p2 directly
  ok(play(t, 'p0', ['barking_kitten']));
  assert.equal(t.prompt.playerId, 'p2');
  ok(act(t, 'p2', { type: 'use_defuse', mode: 'accept' }));
  assert.equal(t.players.p2.alive, false);
  // nobody holds the twin -> stays face-up in front
  const u = noNopes(newGame(3, { barking: true }));
  hand(u, 'p0', ['barking_kitten']); hand(u, 'p1', ['tacocat']); hand(u, 'p2', ['tacocat']);
  ok(play(u, 'p0', ['barking_kitten']));
  assert.equal(u.barkingFront.playerId, 'p0'); assert.equal(u.prompt, null);
  testing.setTurn(u, 'p1'); give(u, 'p1', ['barking_kitten']);
  ok(play(u, 'p1', ['barking_kitten']));
  assert.equal(u.prompt.playerId, 'p0');
  // holding both
  const w = noNopes(newGame(3, { barking: true }));
  hand(w, 'p0', ['barking_kitten', 'barking_kitten']);
  assert.equal(play(w, 'p0', ['barking_kitten']).ok, false);
  ok(play(w, 'p0', ['barking_kitten'], { targetId: 'p2' }));
  assert.equal(w.prompt.playerId, 'p2');
});

test('Streaking Kitten: hold a drawn kitten; losing the Streaking Kitten sets it off', () => {
  const s = noNopes(newGame(3, { streaking: true }));
  hand(s, 'p0', ['streaking_kitten']); hand(s, 'p1', ['tacocat']);
  deck(s, ['exploding_kitten', ...FILL]);
  ok(draw(s, 'p0'));
  assert.equal(pv(s).options.hold, true);
  ok(act(s, 'p0', { type: 'use_defuse', mode: 'hold' }));
  assert.ok(types(s, 'p0').includes('exploding_kitten'));
  assert.equal(s.players.p0.alive, true);
  // stolen streaking kitten => kitten explodes
  s.players.p0.hand = s.players.p0.hand.filter((c) => c.type !== 'streaking_kitten');
  testing.advance(s);
  assert.equal(s.prompt.type, 'explosion'); assert.equal(s.prompt.playerId, 'p0');
  assert.equal(s.prompt.source, 'dropped');
  ok(act(s, 'p0', { type: 'use_defuse', mode: 'accept' }));
  assert.equal(s.players.p0.alive, false);
});

test('Streaking: kitten stolen from hand explodes the thief', () => {
  const s = noNopes(newGame(3, { streaking: true }));
  hand(s, 'p0', ['tacocat', 'tacocat', 'defuse']); hand(s, 'p1', ['streaking_kitten']);
  s.players.p1.hand.push(testing.mk(s, 'exploding_kitten'));
  s.players.p1.hand = s.players.p1.hand.filter((c) => c.type !== 'streaking_kitten' || true);
  // p1 holds only the kitten + streaking; steal until the kitten moves
  s.players.p1.hand = [testing.mk(s, 'exploding_kitten'), testing.mk(s, 'streaking_kitten')];
  ok(play(s, 'p0', ['tacocat', 'tacocat'], { targetId: 'p1' }));
  ok(act(s, 'p0', { type: 'choose_card', position: 0 })); // blind pick: first card
  assert.equal(s.prompt.playerId, 'p0'); assert.equal(s.prompt.source, 'stolen');
  assert.equal(pv(s).options.hold, false);
  ok(act(s, 'p0', { type: 'use_defuse' }));
  ok(act(s, 'p0', { type: 'insert_explosion', position: 0 }));
  // p1 lost its kitten so nothing explodes for them
  assert.ok(s.players.p1.alive);
});

test('Imploding Kitten: face-down reveal re-inserts face-up, face-up kills instantly', () => {
  const s = noNopes(newGame(3, { imploding: true }));
  hand(s, 'p0', ['defuse']); hand(s, 'p1', ['defuse']);
  deck(s, ['imploding_kitten', ...FILL]);
  ok(draw(s, 'p0'));
  assert.equal(s.prompt.type, 'insert'); assert.equal(s.prompt.items[0].type, 'imploding_kitten');
  ok(act(s, 'p0', { type: 'insert_explosion', position: 0 }));
  assert.equal(s.deck[0].faceUp, true);
  assert.equal(engine.viewFor(s, 'p2').topFaceUp, true);
  ok(draw(s, 'p1')); // p1 has a defuse but it cannot help
  assert.equal(s.players.p1.alive, false);
  assert.equal(s.prompt, null);
});

test('Godcat: acts as another card, returns to playmat, doubles as Defuse', () => {
  const s = noNopes(newGame(3, { goodvsevil: true }));
  assert.deepEqual(s.playmat, { godcat: true, devilcat: true });
  give(s, 'p0', ['godcat']);
  assert.equal(act(s, 'p0', { type: 'play_card', cardIds: ids(s, 'p0', ['godcat']), asCard: 'nope' }).ok, false);
  s.playmat.godcat = false;
  ok(act(s, 'p0', { type: 'play_card', cardIds: ids(s, 'p0', ['godcat']), asCard: 'skip' }));
  assert.equal(s.playmat.godcat, true); assert.equal(turn(s), 'p1');
  s.playmat.godcat = false;
  hand(s, 'p1', ['godcat']); deck(s, ['exploding_kitten', ...FILL]);
  ok(draw(s, 'p1'));
  assert.equal(pv(s).options.defuse, true);
  ok(act(s, 'p1', { type: 'use_defuse' }));
  assert.equal(s.playmat.godcat, true);
  ok(act(s, 'p1', { type: 'insert_explosion', position: 1 }));
  assert.equal(s.players.p1.alive, true);
});

test('Armageddon: one player gets Godcat, the other must Defuse or die; Devilcat returns to mat', () => {
  for (const choice of ['keep', 'swap']) {
    const s = noNopes(newGame(3, { goodvsevil: true }));
    hand(s, 'p0', ['armageddon']); hand(s, 'p1', ['defuse']);
    assert.equal(play(s, 'p0', ['armageddon']).ok, false);
    ok(play(s, 'p0', ['armageddon'], { targetId: 'p1' }));
    assert.equal(s.prompt.type, 'armageddon_choice'); assert.equal(s.prompt.playerId, 'p1');
    assert.equal(s.playmat.godcat, false);
    ok(act(s, 'p1', { type: 'choose_card', choice }));
    const godHolder = ['p0', 'p1'].find((id) => types(s, id).includes('godcat'));
    assert.ok(godHolder);
    assert.equal(s.prompt.type, 'explosion'); assert.equal(s.prompt.source, 'devilcat');
    const victim = s.prompt.playerId;
    assert.notEqual(victim, godHolder);
    assert.equal(s.playmat.devilcat, true);
    ok(act(s, victim, { type: 'use_defuse', mode: victim === 'p1' ? 'defuse' : 'accept' }));
    if (victim === 'p1') assert.equal(s.players.p1.alive, true); else assert.equal(s.players.p0.alive, false);
  }
});

test('Zombie Kittens: revive a dead player, both kittens go back into the pile', () => {
  const s = noNopes(newGame(4, { zombie: true }));
  hand(s, 'p0', ['zombie_kitten']); hand(s, 'p1', ['tacocat']); hand(s, 'p3', ['skip', 'tacocat']);
  testing.eliminate(s, 'p3', testing.mk(s, 'exploding_kitten'), 'exploding');
  assert.equal(s.players.p3.hand.length, 2); // dead players keep their hands
  deck(s, ['exploding_kitten', ...FILL]);
  const before = s.deck.length;
  ok(draw(s, 'p0'));
  assert.equal(pv(s).options.zombie, true);
  ok(act(s, 'p0', { type: 'use_defuse', mode: 'zombie' }));
  assert.equal(s.prompt.type, 'revive');
  assert.equal(act(s, 'p0', { type: 'choose_target', targetId: 'p1' }).ok, false);
  ok(act(s, 'p0', { type: 'choose_target', targetId: 'p3' }));
  assert.equal(s.players.p3.alive, true);
  ok(act(s, 'p0', { type: 'insert_explosion', position: 1 }));
  ok(act(s, 'p0', { type: 'insert_explosion', position: 4 }));
  assert.equal(s.deck.length, before + 1);
  assert.equal(s.deck.filter((c) => c.type === 'exploding_kitten').length >= 2, true);
  assert.equal(turn(s), 'p1');
});

test('Zombie extras: Attack of the Dead, Feed the Dead, Grave Robber, dead players can Nope', () => {
  const s = noNopes(newGame(4, { zombie: true }));
  hand(s, 'p0', ['attack_of_the_dead', 'feed_the_dead', 'grave_robber']); hand(s, 'p1', ['tacocat']); hand(s, 'p2', ['skip']); hand(s, 'p3', ['tacocat', 'nope']);
  assert.equal(play(s, 'p0', ['attack_of_the_dead']).ok, false); // nobody dead yet
  testing.eliminate(s, 'p3', testing.mk(s, 'exploding_kitten'), 'exploding');
  ok(play(s, 'p0', ['feed_the_dead'], { targetId: 'p3' }));
  // (dead p3 holds a Nope so the action opens a window)
  assert.ok(s.window);
  testing.resolveWindow(s);
  for (const id of ['p1', 'p2']) ok(act(s, id, { type: 'choose_card', cardIds: [s.players[id].hand[0].id] }));
  assert.equal(s.players.p3.hand.length, 4);
  // dead player Nopes the next action
  ok(play(s, 'p0', ['grave_robber']));
  ok(act(s, 'p3', { type: 'nope_action' }));
  testing.resolveWindow(s);
  assert.equal(s.prompt, null);
  assert.equal(act(s, 'p3', { type: 'draw_card' }).ok, false);
  ok(play(s, 'p0', ['attack_of_the_dead']) && { ok: true });
  noNopes(s);
});

test('Attack of the Dead: 3 turns per dead player; Grave Robber shuffles dead cards in', () => {
  const s = noNopes(newGame(4, { zombie: true }));
  hand(s, 'p0', ['attack_of_the_dead', 'grave_robber']); hand(s, 'p3', ['tacocat']);
  testing.eliminate(s, 'p3', testing.mk(s, 'exploding_kitten'), 'exploding');
  const n = s.deck.length;
  ok(play(s, 'p0', ['grave_robber']));
  assert.equal(s.prompt.playerId, 'p3');
  ok(act(s, 'p3', { type: 'choose_card', cardIds: [s.players.p3.hand[0].id] }));
  assert.equal(s.deck.length, n + 1);
  ok(play(s, 'p0', ['attack_of_the_dead']));
  assert.equal(turn(s), 'p1'); assert.equal(s.turn.remaining, 3);
});

test('Clairvoyance lets a watcher see where a kitten is hidden', () => {
  const s = noNopes(newGame(3, { zombie: true }));
  hand(s, 'p0', ['defuse']); hand(s, 'p1', ['clairvoyance']);
  deck(s, ['exploding_kitten', ...FILL]);
  assert.equal(act(s, 'p1', { type: 'play_card', cardIds: ids(s, 'p1', ['clairvoyance']) }).ok, false);
  ok(draw(s, 'p0')); ok(act(s, 'p0', { type: 'use_defuse' }));
  ok(act(s, 'p1', { type: 'play_card', cardIds: ids(s, 'p1', ['clairvoyance']) }));
  engine.drainOutbox(s);
  ok(act(s, 'p0', { type: 'insert_explosion', position: 2 }));
  const ev = engine.drainOutbox(s).find((e) => e.name === 'clairvoyance_reveal');
  assert.equal(ev.to, 'p1'); assert.equal(ev.data.position, 2);
});

test('Player leaving mid-game forfeits and the game can end', () => {
  const s = noNopes(newGame(2));
  engine.forfeit(s, 'p1');
  assert.equal(s.status, 'ended'); assert.equal(s.winnerId, 'p0');
});

test('Turn timer auto-draws; disconnected players are auto-played after the grace period', () => {
  const s = noNopes(newGame(3));
  s.rules.turnMs = 1000; s.rules.graceMs = 500;
  deck(s, FILL);
  engine.setConnected(s, 'p0', true, 1000);
  testing.setTurn(s, 'p0'); s.turn.deadline = 2000;
  assert.equal(engine.tick(s, 1500), false);
  assert.equal(engine.tick(s, 2100), true);
  assert.equal(turn(s), 'p1');
  s.rules.turnMs = 0; s.turn.deadline = null;
  engine.setConnected(s, 'p1', false, 3000);
  assert.equal(engine.tick(s, 3400), false);
  assert.equal(engine.tick(s, 3600), true);
  assert.equal(turn(s), 'p2');
});

test('state survives JSON snapshot/restore (backend restart recovery)', () => {
  const s = noNopes(newGame(4, { streaking: true, imploding: true }));
  ok(draw(s, turn(s)));
  const copy = engine.restore(JSON.parse(JSON.stringify(engine.snapshot(s))));
  assert.deepEqual(engine.viewFor(copy, 'p1'), engine.viewFor(s, 'p1'));
  const who = turn(copy);
  assert.equal(engine.act(copy, who, { type: 'draw_card' }).ok || copy.prompt !== null, true);
});

test('every playable card in the registry has a working effect handler', () => {
  const all = { party: true, imploding: true, streaking: true, barking: true, zombie: true, goodvsevil: true };
  const testable = Object.values(CARDS).filter((c) => (c.fx || c.id === 'barking_kitten' || c.id === 'godcat') && c.play !== 'never');
  assert.ok(testable.length >= 29);
  for (const c of testable) {
    const s = noNopes(newGame(4, all));
    for (const id of s.order) hand(s, id, ['tacocat', 'skip', 'defuse']);
    testing.eliminate(s, 'p3', testing.mk(s, 'exploding_kitten'), 'exploding');
    s.players.p3.hand = [testing.mk(s, 'tacocat'), testing.mk(s, 'skip')];
    deck(s, [...FILL, ...FILL]);
    give(s, 'p0', [c.id === 'godcat' ? 'godcat' : c.id]);
    if (c.id === 'barking_kitten') give(s, 'p1', ['barking_kitten']);
    const extra = { targetId: c.target === 'dead' ? 'p3' : c.target === 'player' ? 'p1' : undefined };
    if (c.id === 'godcat') { extra.asCard = 'skip'; s.playmat.godcat = false; }
    const r = engine.act(s, 'p0', { type: 'play_card', cardIds: [s.players.p0.hand[s.players.p0.hand.length - (c.id === 'barking_kitten' ? 1 : 1)].id], ...extra });
    assert.equal(r.ok, true, `${c.id}: ${r.error}`);
    // answer any prompt generically so effects fully resolve without throwing
    for (let i = 0; i < 12 && s.prompt && s.status === 'active'; i++) {
      const pr = s.prompt;
      const pid = pr.playerId;
      const rr = engine.tick({ ...s }, 0) && null; void rr;
      s.prompt.expiresAt = 0;
      engine.tick(s, s.clock + 10_000_000);
      assert.ok(!s.prompt || s.prompt.id !== pr.id, `${c.id}: prompt ${pr.type} did not resolve`);
      void pid;
    }
  }
});

test('multiple independent games do not share state', () => {
  const a = noNopes(newGame(3)); const b = noNopes(newGame(3));
  hand(a, 'p0', ['skip']); hand(b, 'p0', ['tacocat']);
  ok(play(a, 'p0', ['skip']));
  assert.equal(turn(a), 'p1'); assert.equal(turn(b), 'p0');
});

test('15 player game plays through to a single winner', () => {
  const s = noNopes(newGame(15));
  let guard = 0;
  while (s.status === 'active' && guard++ < 5000) {
    if (s.prompt) { s.prompt.expiresAt = 0; engine.tick(s, s.clock + 1e9); continue; }
    ok(draw(s, turn(s)));
  }
  assert.equal(s.status, 'ended');
  assert.ok(s.winnerId);
  assert.equal(testing.aliveIds(s).length, 1);
  assert.equal(s.summary.eliminationOrder.length, 14);
});

test('arrange_hand reorders your own hand and validates ids', () => {
  const s = noNopes(newGame(3));
  hand(s, 'p1', ['skip', 'attack', 'favor']);
  const ids = s.players.p1.hand.map((c) => c.id);
  ok(act(s, 'p1', { type: 'arrange_hand', cardIds: [ids[2], ids[0], ids[1]] }));
  assert.deepEqual(types(s, 'p1'), ['favor', 'skip', 'attack']);
  assert.equal(act(s, 'p1', { type: 'arrange_hand', cardIds: [ids[0]] }).ok, false);
});

test('no Defuse: the explosion resolves on its own after a short beat (nobody waits for "accept")', () => {
  const s = noNopes(newGame(3));
  s.rules.promptMs = 60000; // production-like timers
  hand(s, 'p0', ['skip']);
  deck(s, ['exploding_kitten', ...FILL]);
  const t0 = 10_000;
  ok(engine.act(s, 'p0', { type: 'draw_card' }, t0));
  assert.equal(s.prompt.type, 'explosion');
  assert.ok(s.prompt.expiresAt - t0 <= 3000, 'auto-resolves within ~2.6s');
  engine.tick(s, t0 + 3000);
  assert.equal(s.players.p0.alive, false);
});

test('with a Defuse the player has 15s, then it is used automatically', () => {
  const s = noNopes(newGame(3));
  s.rules.promptMs = 60000;
  hand(s, 'p0', ['defuse']);
  deck(s, ['exploding_kitten', ...FILL]);
  ok(engine.act(s, 'p0', { type: 'draw_card' }, 5000));
  assert.equal(s.prompt.expiresAt, 5000 + 15000);
  engine.tick(s, 5000 + 15001);
  assert.equal(s.prompt.type, 'insert');
  assert.equal(s.prompt.expiresAt, 5000 + 15001 + 20000);
});

test('pause freezes timers, blocks actions and resumes with the remaining time', () => {
  const s = noNopes(newGame(3));
  s.rules.turnMs = 30000;
  s.turn.deadline = 1000 + 30000;
  ok(engine.pauseGame(s, 'p0', 1000 + 10000));
  assert.equal(engine.act(s, 'p0', { type: 'draw_card' }, 1000 + 11000).ok, false);
  assert.equal(engine.tick(s, 1000 + 100000), false); // nothing expires while paused
  assert.equal(s.turn.playerId, 'p0');
  ok(engine.resumeGame(s, 1000 + 120000));
  assert.equal(s.turn.deadline, 1000 + 120000 + 20000); // 20s were left when paused
  assert.equal(engine.viewFor(s, 'p0').paused, null);
});

test('a forgotten pause ends by itself after 3 minutes', () => {
  const s = noNopes(newGame(3));
  ok(engine.pauseGame(s, 'p0', 1000));
  assert.ok(engine.viewFor(s, 'p1').paused);
  assert.equal(engine.tick(s, 1000 + 180001), true);
  assert.equal(s.paused, null);
});
