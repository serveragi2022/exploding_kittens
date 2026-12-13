'use strict';
// A small, friendly bot brain. It only uses information a human player at the table could see
// (its own hand, how many kittens are left in the pile, how many cards everyone holds).
const { CARDS } = require('./cards');

const NAMES = ['Mochi', 'Biscuit', 'Pixel', 'Nugget', 'Tofu', 'Waffles', 'Pickles', 'Bean', 'Noodle', 'Pancake', 'Sprout', 'Muffin'];

/** Returns an action for engine.act(), or null to draw. */
function decide(s, id, rng = Math.random, playedThisTurn = 0) {
  const p = s.players[id];
  if (!p || !p.alive || playedThisTurn >= 2) return null;
  const hand = p.hand;
  const of = (t) => hand.filter((c) => c.type === t);
  const kittens = s.deck.filter((c) => c.type === 'exploding_kitten' || c.type === 'imploding_kitten').length;
  const danger = s.deck.length ? kittens / s.deck.length : 0;
  const victims = s.order.filter((x) => x !== id && s.players[x].alive && s.players[x].hand.length > 0);
  const pickVictim = () => victims[Math.floor(rng() * victims.length)];
  const play = (cards, extra = {}) => ({ type: 'play_card', cardIds: cards.map((c) => c.id), ...extra });

  // dodge the draw when the pile looks scary
  if (danger > 0.16 || (danger > 0.08 && rng() < 0.25)) {
    for (const t of ['skip', 'super_skip', 'attack', 'attack_2x']) if (of(t).length) return play([of(t)[0]]);
    if (of('shuffle').length && rng() < 0.5) return play([of('shuffle')[0]]);
  }
  if (of('see_future').length && rng() < 0.5) return play([of('see_future')[0]]);
  if (of('favor').length && victims.length && rng() < 0.4) return play([of('favor')[0]], { targetId: pickVictim() });
  // a pair of the same cat steals a card
  if (victims.length && rng() < 0.3) {
    const cats = hand.filter((c) => CARDS[c.type] && CARDS[c.type].kind === 'cat');
    const byType = {};
    for (const c of cats) (byType[c.type] = byType[c.type] || []).push(c);
    const pair = Object.values(byType).find((l) => l.length >= 2);
    if (pair) return play(pair.slice(0, 2), { targetId: pickVictim() });
  }
  if (of('shuffle').length && danger > 0.1 && rng() < 0.3) return play([of('shuffle')[0]]);
  return null;
}

/** What a bot does when it draws a kitten. Holding it forever would stall the game, so it only holds sometimes. */
function explosionMode(o, aliveCount, rng = Math.random) {
  if (!o) return null;
  if (o.defuse) return 'defuse';
  if (o.zombie) return 'zombie';
  if (o.hold && aliveCount > 2 && rng() < 0.3) return 'hold';
  return 'accept';
}

module.exports = { decide, explosionMode, NAMES };
