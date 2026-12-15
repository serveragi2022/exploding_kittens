'use strict';
// A small, friendly bot brain with three levels. It only uses information a human at the table could see:
// its own hand, what it peeked with See the Future, how many kittens are left, and how many cards others hold.
const { CARDS } = require('./cards');

const NAMES = ['Mochi', 'Biscuit', 'Pixel', 'Nugget', 'Tofu', 'Waffles', 'Pickles', 'Bean', 'Noodle', 'Pancake', 'Sprout', 'Muffin'];
const LEVELS = ['easy', 'normal', 'smart'];
const isKitten = (t) => t === 'exploding_kitten' || t === 'imploding_kitten';

function nextAlive(s, fromId) {
  const n = s.order.length;
  let i = s.order.indexOf(fromId);
  for (let k = 0; k < n; k++) {
    i = (i + (s.direction >= 0 ? 1 : -1) + n) % n;
    if (s.players[s.order[i]].alive) return s.order[i];
  }
  return null;
}

/** Returns an action for engine.act(), or null to draw. */
function decide(s, id, rng = Math.random, playedThisTurn = 0, level = 'normal') {
  const p = s.players[id];
  if (!p || !p.alive || playedThisTurn >= 2) return null;
  const hand = p.hand;
  const of = (t) => hand.filter((c) => c.type === t);
  const kittens = s.deck.filter((c) => isKitten(c.type)).length;
  const danger = s.deck.length ? kittens / s.deck.length : 0;
  const victims = s.order.filter((x) => x !== id && s.players[x].alive && s.players[x].hand.length > 0);
  const smart = level === 'smart';
  const pickVictim = () => (smart ? [...victims].sort((a, b) => s.players[b].hand.length - s.players[a].hand.length)[0] : victims[Math.floor(rng() * victims.length)]);
  const play = (cards, extra = {}) => ({ type: 'play_card', cardIds: cards.map((c) => c.id), ...extra });
  if (level === 'easy' && rng() < 0.7) return null; // easy bots mostly just draw

  // what do I know about the next card?
  const peek = smart && s.private[id] && s.private[id].peek ? s.private[id].peek.cards : null;
  const nextIsKitten = !!(peek && peek.length && isKitten(peek[0].type));
  const hasDefuse = of('defuse').length > 0;
  const scared = nextIsKitten ? !hasDefuse || rng() < 0.3
    : level === 'easy' ? false
    : smart ? danger > (hasDefuse ? 0.16 : 0.07) || (danger > 0.08 && rng() < 0.25)
    : danger > 0.16 || (danger > 0.08 && rng() < 0.25);
  if (scared) {
    for (const t of ['skip', 'super_skip', 'attack', 'attack_2x', 'draw_bottom']) if (of(t).length) return play([of(t)[0]]);
    if (of('targeted_attack').length && victims.length) return play([of('targeted_attack')[0]], { targetId: pickVictim() });
    if (of('shuffle').length && (smart || rng() < 0.5)) return play([of('shuffle')[0]]);
  }
  if (smart && of('see_future').length && !peek) return play([of('see_future')[0]]);
  if (!smart && of('see_future').length && rng() < 0.5) return play([of('see_future')[0]]);
  if (of('favor').length && victims.length && rng() < 0.4) return play([of('favor')[0]], { targetId: pickVictim() });
  // a pair of the same cat steals a card
  if (victims.length && rng() < (smart ? 0.45 : 0.3)) {
    const cats = hand.filter((c) => CARDS[c.type] && CARDS[c.type].kind === 'cat');
    const byType = {};
    for (const c of cats) (byType[c.type] = byType[c.type] || []).push(c);
    const pair = Object.values(byType).find((l) => l.length >= 2);
    if (pair) return play(pair.slice(0, 2), { targetId: pickVictim() });
  }
  if (of('shuffle').length && danger > 0.1 && rng() < 0.3) return play([of('shuffle')[0]]);
  return null;
}

/** Should this bot play a Nope on the open window right now? */
function shouldNope(s, id, level = 'normal', rng = Math.random) {
  const w = s.window, p = s.players[id];
  if (!w || !p || !p.alive || level === 'easy' || !p.hand.some((c) => c.type === 'nope')) return false;
  const last = w.nopes.length ? w.nopes[w.nopes.length - 1].playerId : null;
  if (last === id) return false;
  const fx = w.fx || {}, smart = level === 'smart', noped = w.nopes.length % 2 === 1;
  if (noped) return w.actorId === id && rng() < (smart ? 0.7 : 0.2); // save my own play
  if (w.actorId === id) return false;
  if (fx.targetId === id && ['pair', 'triple', 'five', 'favor', 'attack'].includes(fx.kind)) return rng() < (smart ? 0.85 : 0.35);
  if (smart && fx.kind === 'attack' && !fx.targeted && nextAlive(s, w.actorId) === id) return rng() < 0.6;
  return false;
}

/** Smart bots hide a defused kitten near the top so the next player is likely to find it. */
function insertPosition(s, level, rng = Math.random) {
  if (level !== 'smart') return null;
  return rng() < 0.6 ? 0 : Math.min(1, s.deck.length);
}

/** What a bot does when it draws a kitten. Holding it forever would stall the game, so it only holds sometimes. */
function explosionMode(o, aliveCount, rng = Math.random) {
  if (!o) return null;
  if (o.defuse) return 'defuse';
  if (o.zombie) return 'zombie';
  if (o.hold && aliveCount > 2 && rng() < 0.3) return 'hold';
  return 'accept';
}

module.exports = { decide, shouldNope, insertPosition, explosionMode, LEVELS, NAMES };
