'use strict';
/**
 * Data-driven card registry for "Exploding Kittens – Party Edition".
 * All card text here is ORIGINAL wording; mechanics were cross-checked against the
 * publicly available rule sheets of each edition. Where this game deliberately differs
 * (house rules, simplified physical mechanics like "blind"/"mark") it is noted in README.
 *
 * play:    'turn'  -> playable by the active player during their turn
 *          'now'   -> playable at any time when no action/choice is pending
 *          'combo' -> only usable inside a 2/3/5 card combo
 *          'never' -> cannot be played directly (kittens, defuse, passive cards)
 * target:  'player' (living opponent) | 'dead' (eliminated player) | null
 * fx:      effect descriptor consumed by engine.execFx()
 */

const CARDS = {};
function def(id, name, kind, emoji, color, desc, extra = {}) {
  CARDS[id] = Object.assign(
    { id, name, kind, emoji, color, desc, play: 'turn', target: null, nopeable: true, tags: [], godOk: false, comboOk: true },
    extra
  );
}

// ---- Kittens & protection -------------------------------------------------------
def('exploding_kitten', 'Exploding Kitten', 'kitten', '💥', '#ef4444',
  'Drawn from the pile it explodes you unless you Defuse it, hold it with a Streaking Kitten, or answer with a Zombie Kitten.',
  { play: 'never', comboOk: false, nopeable: false });
def('imploding_kitten', 'Imploding Kitten', 'kitten', '🕳️', '#6d28d9',
  'Drawn face-down: reveal it and slide it back FACE-UP anywhere. Drawn face-up: you are out instantly. Nothing can save you.',
  { play: 'never', comboOk: false, nopeable: false });
def('defuse', 'Defuse', 'defuse', '🛟', '#22c55e',
  'Answer an explosion: discard this, then secretly slide the kitten back into the pile wherever you like.',
  { play: 'never', nopeable: false, tags: ['defense'] });
def('zombie_kitten', 'Zombie Kitten', 'protect', '🧟', '#84cc16',
  'Instead of exploding, hide your kitten back in the pile and revive one eliminated player (who must also hide their kitten).',
  { play: 'never', nopeable: false, tags: ['defense'], comboOk: false });
def('streaking_kitten', 'Streaking Kitten', 'passive', '🏃', '#f97316',
  'While in your hand you may keep one drawn Exploding Kitten secretly. Lose this card and the kitten goes off!',
  { play: 'never', comboOk: false, nopeable: false, tags: ['defense'] });
def('barking_kitten', 'Barking Kitten', 'special', '🐶', '#a16207',
  'Play it face-up and call for its twin. Whoever holds the other one must Defuse or explode. Hold both: pick any victim. Cannot be Noped.',
  { play: 'turn', nopeable: false, comboOk: false });
def('godcat', 'Godcat', 'special', '😇', '#facc15',
  'Played as ANY action card except Nope. Afterwards it returns to the playmat. Also works as a Defuse.',
  { play: 'turn', comboOk: false, nopeable: true });
def('devilcat', 'Devilcat', 'special', '😈', '#dc2626',
  'Lives on the playmat. If it lands in front of you at the end of an Armageddon you must Defuse or die.',
  { play: 'never', comboOk: false, nopeable: false });

// ---- Core actions -------------------------------------------------------------
def('nope', 'Nope', 'reaction', '🚫', '#64748b',
  'Cancel any action (not a kitten or Defuse). A Nope can itself be Noped to create a Yup. Playable out of turn.',
  { play: 'now', nopeable: false, tags: ['defense'] });
def('attack', 'Attack', 'action', '⚔️', '#f43f5e',
  'End your turn(s) without drawing. The next player takes 2 turns in a row (attacks stack).',
  { fx: { kind: 'attack', n: 2 }, godOk: true, tags: ['attack'] });
def('attack_2x', 'Attack (2x)', 'action', '🗡️', '#fb7185',
  'Same as Attack: skip drawing, next player takes 2 turns. Stacks with other attacks.',
  { fx: { kind: 'attack', n: 2 }, godOk: true, tags: ['attack'] });
def('targeted_attack', 'Targeted Attack', 'action', '🎯', '#e11d48',
  'End your turn(s) without drawing. ANY player you choose takes 2 turns in a row; play continues after them.',
  { fx: { kind: 'attack', n: 2, targeted: true }, target: 'player', godOk: true, tags: ['attack'] });
def('personal_attack', 'Personal Attack', 'action', '🪞', '#be123c',
  'Aimed at yourself: take THREE turns in a row (this one plus two more). You still draw as normal.',
  { fx: { kind: 'personal_attack' }, godOk: true, tags: ['attack'] });
def('attack_of_the_dead', 'Attack of the Dead', 'action', '☠️', '#4d7c0f',
  'End your turn(s) without drawing. Next player takes 3 turns for EVERY eliminated player. Needs at least one.',
  { fx: { kind: 'attack_dead' }, godOk: true, tags: ['attack'] });
def('skip', 'Skip', 'action', '⏭️', '#0ea5e9',
  'End ONE of your turns without drawing.', { fx: { kind: 'end', mode: 'one' }, godOk: true, tags: ['defense'] });
def('super_skip', 'Super Skip', 'action', '⏩', '#0284c7',
  'End ALL of your pending turns without drawing.', { fx: { kind: 'end', mode: 'all' }, godOk: true, tags: ['defense'] });
def('reverse', 'Reverse', 'action', '🔄', '#06b6d4',
  'Flip the direction of play and end one turn without drawing.', { fx: { kind: 'reverse' }, godOk: true, tags: ['defense'] });
def('favor', 'Favor', 'action', '🙏', '#eab308',
  'Pick a player: they hand you one card of THEIR choice.', { fx: { kind: 'favor' }, target: 'player', godOk: true, tags: ['steal'] });
def('shuffle', 'Shuffle', 'action', '🔀', '#8b5cf6',
  'Shuffle the draw pile.', { fx: { kind: 'shuffle' }, godOk: true, tags: ['chaos'] });
def('see_future', 'See the Future', 'action', '🔮', '#a855f7',
  'Secretly peek at the top 3 cards.', { fx: { kind: 'see', n: 3 }, godOk: true, tags: ['future'] });
def('see_future_5', 'See the Future (5x)', 'action', '🔭', '#9333ea',
  'Secretly peek at the top 5 cards.', { fx: { kind: 'see', n: 5 }, godOk: true, tags: ['future'] });
def('alter_future', 'Alter the Future', 'action', '🪄', '#c026d3',
  'Peek at the top 3 cards and put them back in any order.', { fx: { kind: 'alter', n: 3 }, godOk: true, tags: ['future'] });
def('alter_future_5', 'Alter the Future (5x)', 'action', '🎩', '#a21caf',
  'Peek at the top 5 cards and put them back in any order.', { fx: { kind: 'alter', n: 5 }, godOk: true, tags: ['future'] });
def('share_future', 'Share the Future', 'action', '📡', '#d946ef',
  'Peek at and reorder the top 3 cards, then show them to the next player.', { fx: { kind: 'share', n: 3 }, godOk: true, tags: ['future'] });
def('reveal_future', 'Reveal the Future', 'action', '📣', '#ec4899',
  'Show the top 3 cards to EVERYONE, order unchanged.', { fx: { kind: 'reveal', n: 3 }, godOk: true, tags: ['future'] });
def('draw_bottom', 'Draw from the Bottom', 'action', '⤵️', '#14b8a6',
  'End your turn by drawing the BOTTOM card instead of the top.', { fx: { kind: 'draw_bottom' }, godOk: true, tags: ['chaos'] });
def('raising_heck', 'Raising Heck', 'action', '🔥', '#f97316',
  'Look at the bottom card: keep it, or slap it on top of the pile. Either way your turn ends.',
  { fx: { kind: 'raising_heck' }, godOk: true, tags: ['chaos'] });
def('bury', 'Bury', 'action', '⚰️', '#78716c',
  'Draw the top card, look at it, then secretly bury it anywhere in the pile. Ends your turn.',
  { fx: { kind: 'bury' }, godOk: true, tags: ['defense'] });
def('swap_top_bottom', 'Swap Top and Bottom', 'action', '🙃', '#10b981',
  'Swap the top and bottom cards of the pile without looking.', { fx: { kind: 'swap' }, godOk: true, tags: ['chaos'] });
def('garbage_collection', 'Garbage Collection', 'action', '🗑️', '#65a30d',
  'Every player with cards secretly feeds one card into the pile, then the pile is shuffled.',
  { fx: { kind: 'garbage' }, godOk: true, tags: ['chaos'] });
def('potluck', 'Potluck', 'action', '🍲', '#ea580c',
  'Starting with you and following the direction of play, every player with cards puts one face-down on TOP of the pile.',
  { fx: { kind: 'potluck' }, godOk: true, tags: ['chaos'] });
def('ill_take_that', "I'll Take That", 'action', '🧲', '#db2777',
  'Stick it on another player. The next card they draw is secretly handed to YOU (a kitten means you must defuse it).',
  { fx: { kind: 'itt' }, target: 'player', godOk: true, tags: ['steal'] });
def('tower_of_power', 'Tower of Power', 'action', '👑', '#ca8a04',
  'Wear the crown: you receive the 6-card stash. Anyone stealing from you must take a random stash card instead of a hand card.',
  { fx: { kind: 'tower' }, tags: ['defense'], godOk: false });
def('feed_the_dead', 'Feed the Dead', 'action', '🍖', '#65a30d',
  'NOW: pick an eliminated player. All other living players with cards give them one card of their choice.',
  { play: 'now', fx: { kind: 'feed_dead' }, target: 'dead', godOk: false, tags: ['chaos'] });
def('grave_robber', 'Grave Robber', 'action', '⚒️', '#57534e',
  'Every eliminated player holding cards shuffles one of them into the draw pile. Needs an eliminated player.',
  { fx: { kind: 'grave_robber' }, godOk: true, tags: ['chaos'] });
def('clairvoyance', 'Clairvoyance', 'special', '👁️', '#7c3aed',
  'NOW: while someone is secretly hiding a kitten, watch exactly where it goes. Dead players may play it too.',
  { play: 'now', nopeable: false, comboOk: true, tags: ['future'] });
def('armageddon', 'Armageddon', 'action', '🌋', '#b91c1c',
  'Needs Godcat AND Devilcat on the playmat. Secretly deal them to you and a target; they may swap. Devilcat explodes, Godcat is won. Ends one turn.',
  { fx: { kind: 'armageddon' }, target: 'player', godOk: false, tags: ['chaos'] });

// ---- Cats --------------------------------------------------------------------------
[
  ['tacocat', 'Tacocat', '🌮', '#f59e0b'],
  ['hairy_potato', 'Hairy Potato Cat', '🥔', '#a8a29e'],
  ['rainbow_cat', 'Rainbow Cat', '🌈', '#38bdf8'],
  ['cattermelon', 'Cattermelon', '🍉', '#4ade80'],
  ['beard_cat', 'Beard Cat', '🧔', '#d6d3d1'],
].forEach(([id, name, emoji, color]) =>
  def(id, name, 'cat', emoji, color, 'Powerless alone. Combine 2 or 3 matching cats to steal.', { play: 'combo', tags: ['cat'] })
);
def('feral_cat', 'Feral Cat', 'cat', '🐈‍⬛', '#52525b', 'A wild cat: counts as any cat card inside a combo.', { play: 'combo', tags: ['cat'] });

// ---- Editions -------------------------------------------------------------------------
const EDITIONS = {
  original: {
    id: 'original', name: 'Original Edition', required: true, official: true,
    desc: 'The 56-card classic: Exploding Kittens, Defuse, Attack, Skip, Nope, Favor, Shuffle, See the Future and five cats.',
    cards: { exploding_kitten: 4, defuse: 6, attack: 4, skip: 4, nope: 5, favor: 4, shuffle: 4, see_future: 5,
      tacocat: 4, hairy_potato: 4, rainbow_cat: 4, cattermelon: 4, beard_cat: 4 },
  },
  party: {
    id: 'party', name: 'Party Pack', official: false,
    desc: 'Party extras bundled for big tables: Alter the Future, Reverse, Draw from the Bottom, Bury and Feral Cats.',
    cards: { alter_future: 4, reverse: 2, draw_bottom: 2, bury: 2, feral_cat: 4 },
  },
  nsfw: {
    id: 'nsfw', name: 'NSFW Edition (18+)', official: true, adult: true, theme: true,
    desc: 'Adult theme switch: same mechanics as Original, cheekier flavour. Requires adult confirmation by the host.',
    cards: {},
  },
  imploding: {
    id: 'imploding', name: 'Imploding Kittens', official: true,
    desc: 'Adds the face-up Imploding Kitten, Reverse, Draw from the Bottom, Alter the Future, Targeted & Personal Attack.',
    cards: { imploding_kitten: 1, reverse: 4, draw_bottom: 4, alter_future: 4, targeted_attack: 3, personal_attack: 2, feral_cat: 2 },
  },
  streaking: {
    id: 'streaking', name: 'Streaking Kittens', official: true,
    desc: 'Streaking Kitten lets you secretly hold a kitten. Adds Super Skip, Swap Top & Bottom, 5x futures and Garbage Collection.',
    cards: { streaking_kitten: 1, super_skip: 1, swap_top_bottom: 3, see_future_5: 1, alter_future_5: 1, garbage_collection: 1 },
  },
  barking: {
    id: 'barking', name: 'Barking Kittens', official: true,
    desc: 'Twin Barking Kittens, Potluck, Share the Future, I’ll Take That and the Tower of Power crown.',
    cards: { barking_kitten: 2, potluck: 2, share_future: 2, ill_take_that: 4, tower_of_power: 1, bury: 2, alter_future: 2 },
  },
  zombie: {
    id: 'zombie', name: 'Zombie Kittens', official: true,
    desc: 'The dead keep their hands and can still Nope. Zombie Kittens save you AND revive someone. Adds Attack of the Dead, Feed the Dead, Grave Robber, Clairvoyance.',
    cards: { zombie_kitten: 5, attack_of_the_dead: 3, feed_the_dead: 2, grave_robber: 1, clairvoyance: 2 },
  },
  goodvsevil: {
    id: 'goodvsevil', name: 'Good vs. Evil', official: true,
    desc: 'Godcat, Devilcat and the Armageddon duel, plus Raising Heck, Reveal the Future, Targeted Attack and Attack (2x).',
    cards: { godcat: 1, devilcat: 1, armageddon: 3, raising_heck: 2, targeted_attack: 2, attack_2x: 2, reveal_future: 3, feral_cat: 4 },
  },
  recipes: {
    id: 'recipes', name: 'Recipes for Disaster', official: false,
    desc: 'Unlocks recipe-based deck building: Attack-focused, Defense-focused, See-the-Future and the custom recipe builder.',
    cards: {}, feature: 'recipes',
  },
};

// Cards that are never scaled for large tables (single copy / fixed pair)
const UNIQUE = new Set(['imploding_kitten', 'streaking_kitten', 'tower_of_power', 'barking_kitten', 'godcat', 'devilcat']);

const RECIPES = {
  classic: { id: 'classic', name: 'Classic Mode', desc: 'Balanced official-style mix.', weights: {} },
  attack: { id: 'attack', name: 'Attack-focused', desc: 'Twice the aggression, fewer shields.', weights: { attack: 2, defense: 0.7, cat: 0.7 } },
  defense: { id: 'defense', name: 'Defense-focused', desc: 'Skips, Nopes and extra Defuses. Slow and tense.', weights: { defense: 1.8, attack: 0.5 }, extraDefuse: true },
  future: { id: 'future', name: 'See-the-Future', desc: 'Loads of future-peeking cards.', weights: { future: 2.2, chaos: 0.8 } },
  custom: { id: 'custom', name: 'Custom Recipe', desc: 'Pick every card count yourself.', weights: {} },
};

function getCard(type) { return CARDS[type]; }
function publicRegistry() {
  return {
    cards: CARDS,
    editions: EDITIONS,
    recipes: RECIPES,
    unique: [...UNIQUE],
  };
}

module.exports = { CARDS, EDITIONS, RECIPES, UNIQUE, getCard, publicRegistry };
