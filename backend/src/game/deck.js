'use strict';
/**
 * Deck generator + validator.
 * Pure function: buildDeckPlan(settings, playerCount, rng) -> plan (never exposes card order).
 * The plan only contains COUNTS; the engine instantiates + shuffles the real cards server-side.
 */
const { CARDS, EDITIONS, RECIPES, UNIQUE } = require('./cards');

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 15;
const NON_POOL = new Set(['exploding_kitten', 'defuse', 'godcat', 'devilcat', 'imploding_kitten']);
const CARD_EXPANSIONS = ['party', 'imploding', 'streaking', 'barking', 'zombie', 'goodvsevil'];
const DECK_MODES = ['auto', 'recipe', 'random_mix', 'random', 'custom'];

function defaultSettings() {
  return {
    editions: { party: false, nsfw: false, imploding: false, streaking: false, barking: false, zombie: false, goodvsevil: false, recipes: false },
    adultConfirmed: false,
    deckMode: 'auto',
    recipe: 'classic',
    customCards: {},
    turnTimer: 30,
    chaos: 'normal',
  };
}

/** Sanitise untrusted settings coming from the client. */
const CHAOS = ['chill', 'normal', 'spicy'];
const HAND = 7;

function normalizeSettings(raw) {
  const d = defaultSettings();
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = { ...d, editions: { ...d.editions } };
  if (r.editions && typeof r.editions === 'object') {
    for (const k of Object.keys(d.editions)) out.editions[k] = r.editions[k] === true;
  }
  out.adultConfirmed = r.adultConfirmed === true;
  out.deckMode = DECK_MODES.includes(r.deckMode) ? r.deckMode : 'auto';
  out.recipe = RECIPES[r.recipe] ? r.recipe : 'classic';
  out.turnTimer = [0, 15, 30, 60].includes(Number(r.turnTimer)) ? Number(r.turnTimer) : d.turnTimer;
  out.chaos = CHAOS.includes(r.chaos) ? r.chaos : 'normal';
  out.customCards = {};
  if (r.customCards && typeof r.customCards === 'object') {
    for (const [k, v] of Object.entries(r.customCards)) {
      const n = Math.floor(Number(v));
      if (CARDS[k] && Number.isFinite(n)) out.customCards[k] = Math.max(0, Math.min(99, n));
    }
  }
  return out;
}

function resolveEditions(settings, rng) {
  let ids;
  if (settings.deckMode === 'random_mix') {
    ids = CARD_EXPANSIONS.filter(() => rng() < 0.5);
    if (!ids.length) ids = [CARD_EXPANSIONS[Math.floor(rng() * CARD_EXPANSIONS.length)]];
  } else {
    ids = CARD_EXPANSIONS.filter((id) => settings.editions[id]);
  }
  if (settings.editions.nsfw) ids.push('nsfw');
  if (settings.editions.recipes) ids.push('recipes');
  return ['original', ...ids];
}

function compatibility(ids, N, settings) {
  const has = (id) => ids.includes(id);
  const warnings = [];
  const errors = [];
  if (has('streaking') && has('imploding')) warnings.push('Streaking Kitten cannot hold the Imploding Kitten; total kittens are balanced automatically.');
  if (has('streaking') && has('goodvsevil')) warnings.push('Streaking Kitten cannot protect you from Devilcat, and Godcat cannot be used as a Defuse for a held kitten.');
  if (has('goodvsevil') && (has('barking') || has('streaking'))) warnings.push('Godcat can never be played as Tower of Power or Barking Kitten and never enters the draw pile (Potluck / Garbage Collection skip it).');
  if (has('barking')) warnings.push('Barking Kittens work as a twin pair; there is only one Tower of Power crown.');
  if (has('zombie') && N === 2) warnings.push('Zombie Kittens: with only 2 players nobody can be revived – the zombie theme is mostly wasted.');
  if (has('zombie')) warnings.push('Zombie Kittens: eliminated players keep their hands and may still play Nope, Feed the Dead and Clairvoyance.');
  if (has('imploding') && has('zombie')) warnings.push('Zombie Kitten cannot save you from the Imploding Kitten.');
  if (has('nsfw')) {
    warnings.push('NSFW Edition is an adult-theme switch (mechanics identical to Original).');
    if (!settings.adultConfirmed) errors.push('NSFW Edition requires the host to confirm that all players are adults.');
  }
  if (has('recipes') && settings.deckMode !== 'recipe' && settings.deckMode !== 'custom') {
    warnings.push('Recipes for Disaster is unlocked – set Deck Mode to "Recipe" to use it.');
  }
  if (N > 5) warnings.push(`House Rules: ${N} players is beyond the official 2–5 player limit. The card pool is multiplied ×${Math.ceil(N / 5)}. This is a custom balance, NOT an official ruleset.`);
  return { warnings, errors };
}

function weightedCount(type, base, weights) {
  if (!base) return 0;
  const tags = CARDS[type].tags || [];
  let mult = 1;
  for (const t of tags) if (weights[t] !== undefined) mult *= weights[t];
  return Math.max(1, Math.round(base * mult));
}

function buildDeckPlan(rawSettings, N, rng = Math.random) {
  const settings = normalizeSettings(rawSettings);
  const errors = [];
  let warnings = [];
  N = Number(N);
  if (!Number.isInteger(N) || N < MIN_PLAYERS || N > MAX_PLAYERS) {
    errors.push(`Players must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
    return { ok: false, errors, warnings, summary: null };
  }
  const ids = resolveEditions(settings, rng);
  const compat = compatibility(ids, N, settings);
  warnings = warnings.concat(compat.warnings);
  errors.push(...compat.errors);

  if (settings.deckMode === 'recipe' && !ids.includes('recipes')) {
    errors.push('Recipe deck mode requires the "Recipes for Disaster" expansion to be enabled.');
  }

  // 1. aggregate enabled editions ONLY
  const base = {};
  for (const id of ids) for (const [t, c] of Object.entries(EDITIONS[id].cards)) base[t] = (base[t] || 0) + c;

  const flags = {
    zombie: ids.includes('zombie'), goodvsevil: ids.includes('goodvsevil'), imploding: ids.includes('imploding'),
    streaking: ids.includes('streaking'), barking: ids.includes('barking'), nsfw: ids.includes('nsfw'),
  };

  // 2. build the non-kitten pool
  let pool = {};
  const recipe = RECIPES[settings.recipe];
  const useCustom = settings.deckMode === 'custom' || (settings.deckMode === 'recipe' && settings.recipe === 'custom');
  const poolTypes = Object.keys(base).filter((t) => !NON_POOL.has(t));
  // Smooth scaling: enough cards for 7-card hands plus ~5 action cards per player left in the draw pile.
  const towerBase = poolTypes.includes('tower_of_power') ? 6 : 0;
  const uniqueTotal = poolTypes.filter((t) => UNIQUE.has(t)).reduce((a, t) => a + base[t], 0);
  const scalableTotal = poolTypes.filter((t) => !UNIQUE.has(t)).reduce((a, t) => a + base[t], 0) || 1;
  const targetPool = HAND * N + towerBase + Math.max(18, 5 * N);
  const scale = Math.max(1, (targetPool - uniqueTotal) / scalableTotal);
  const sc = (n) => Math.max(n, Math.round(n * scale));
  for (const t of poolTypes) {
    pool[t] = UNIQUE.has(t) ? base[t] : sc(base[t]);
  }
  if (settings.deckMode === 'recipe' && !useCustom) {
    for (const t of poolTypes) pool[t] = UNIQUE.has(t) ? base[t] : weightedCount(t, sc(base[t]), recipe.weights);
  }
  if (useCustom) {
    const custom = {};
    for (const [t, n] of Object.entries(settings.customCards)) {
      if (NON_POOL.has(t)) continue; // computed automatically
      if (!base[t]) {
        errors.push(`"${CARDS[t].name}" belongs to a disabled expansion and cannot be used.`);
        continue;
      }
      const cap = UNIQUE.has(t) ? base[t] : Math.max(Math.ceil(base[t] * scale * 2), 2);
      if (n > cap) warnings.push(`${CARDS[t].name} reduced to the maximum of ${cap}.`);
      custom[t] = Math.min(n, cap);
    }
    if (Object.keys(custom).length === 0) {
      errors.push('Custom deck is empty – add some cards.');
    }
    pool = {};
    for (const [t, n] of Object.entries(custom)) if (n > 0) pool[t] = n;
  }
  if (settings.deckMode === 'random') {
    pool = {};
    for (const t of poolTypes) {
      const b = UNIQUE.has(t) ? base[t] : sc(base[t]);
      pool[t] = UNIQUE.has(t) ? (rng() < 0.8 ? b : 0) : Math.max(0, Math.round(b * (0.3 + rng() * 1.5)));
    }
    pool.nope = Math.max(pool.nope || 0, 2);
    pool.skip = Math.max(pool.skip || 0, 2);
  }
  // Barking kittens only function as a twin pair
  if (pool.barking_kitten === 1) { pool.barking_kitten = 2; warnings.push('Barking Kitten comes as a pair – adjusted to 2.'); }
  for (const t of Object.keys(pool)) if (!pool[t]) delete pool[t];

  // 3. kittens & defuse
  const streak = (pool.streaking_kitten || 0) > 0;
  const imploding = flags.imploding ? 1 : 0;
  const chaos = settings.chaos;
  const totalKittens = N - 1 + (streak ? 1 : 0) + (chaos === 'spicy' ? 1 : 0);
  let ek = totalKittens - imploding;
  if (ek < 0) ek = 0;
  const recipeDefuse = settings.deckMode === 'recipe' && recipe.extraDefuse ? Math.ceil(N / 4) : 0;
  // Spare Defuses in the pile keep pace with the kittens: Chill = one per kitten, Normal = one per two, Spicy = one per three.
  let deckDefuse;
  if (N <= 3) deckDefuse = { chill: 3, normal: 2, spicy: 1 }[chaos];
  else deckDefuse = { chill: totalKittens, normal: Math.ceil(totalKittens / 2), spicy: Math.max(1, Math.floor(totalKittens / 3)) }[chaos];
  deckDefuse += recipeDefuse;
  const defuseTotal = N + deckDefuse;
  const stash = (pool.tower_of_power || 0) > 0 ? 6 : 0;

  // 4. hand size / sufficiency
  const poolTotal = Object.values(pool).reduce((a, b) => a + b, 0);
  const towerCount = pool.tower_of_power || 0;
  const dealable = poolTotal - towerCount;
  const minRemaining = Math.max(N, 6);
  let handSize = HAND;
  if (useCustom) while (handSize > 3 && dealable - N * handSize - stash < minRemaining) handSize--;
  if (dealable - N * handSize - stash < minRemaining) {
    errors.push(`Not enough playable cards for ${N} players. Enable more expansions or add cards to the custom deck (have ${dealable}, need at least ${N * 3 + stash + minRemaining}).`);
  } else if (handSize < 7) {
    warnings.push(`Starting hands reduced to ${handSize} cards + 1 Defuse to keep the pile from running out.`);
  }
  if (ek + imploding < 1) errors.push('Deck has no Explosion cards.');

  const drawPile = Math.max(0, dealable - N * handSize - stash) + towerCount + ek + imploding + deckDefuse;
  if (!errors.length && drawPile < N + 2) errors.push('Draw pile would be too small.');

  const cards = Object.entries(pool).map(([type, count]) => ({ type, name: CARDS[type].name, count }));
  const summary = {
    players: N,
    editions: ids.map((id) => ({ id, name: EDITIONS[id].name })),
    deckMode: settings.deckMode,
    recipe: settings.deckMode === 'recipe' ? settings.recipe : null,
    scale: Math.round(scale * 100) / 100,
    houseRules: N > 5,
    chaos,
    dangerPct: drawPile ? Math.round(((ek + imploding) / drawPile) * 100) : 0,
    handSize,
    totalCards: poolTotal + ek + imploding + defuseTotal + (flags.goodvsevil ? 2 : 0),
    drawPileAtStart: drawPile,
    explosionCards: ek + imploding,
    explodingKittens: ek,
    implodingKitten: imploding,
    defuseTotal,
    defuseInDeck: deckDefuse,
    stash,
    playmat: flags.goodvsevil,
    cards,
  };
  const cardTypes = new Set([...Object.keys(pool), 'exploding_kitten', 'defuse']);
  if (imploding) cardTypes.add('imploding_kitten');
  return {
    ok: errors.length === 0,
    errors, warnings, summary, settings,
    pool, ek, imploding, deckDefuse, defuseTotal, handSize, stash,
    playmat: flags.goodvsevil, flags, editionIds: ids,
    cardTypes: [...cardTypes],
  };
}

module.exports = { buildDeckPlan, normalizeSettings, defaultSettings, MIN_PLAYERS, MAX_PLAYERS, CARD_EXPANSIONS, DECK_MODES };
