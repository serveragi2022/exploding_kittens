'use strict';
/**
 * Server-authoritative game engine. State is a plain JSON object (serialisable => persistable
 * and recoverable after a restart). Nothing in here touches sockets or the database.
 *
 *   createGame(...)            -> state
 *   act(state, playerId, act)  -> { ok } | { ok:false, error }
 *   tick(state, now)           -> resolves expired Nope windows / prompts / turn timers
 *   viewFor(state, playerId)   -> what ONE player is allowed to see
 *
 * Side-effects for the network layer are queued in state.outbox ({name,data,to}).
 */
const crypto = require('crypto');
const { CARDS } = require('./cards');

const EXPLOSION_AUTO_MS = 2600, EXPLOSION_CHOICE_MS = 15000, INSERT_MS = 20000, PAUSE_MAX_MS = 180000;
const DEFAULT_RULES = { windowMs: 4000, turnMs: 0, promptMs: 60000, graceMs: 20000 };

let rand = () => crypto.randomInt(0, 0x100000000) / 0x100000000;
function setRng(fn) { rand = fn || (() => crypto.randomInt(0, 0x100000000) / 0x100000000); }
const randInt = (n) => Math.floor(rand() * n);
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class RuleError extends Error {}
const bad = (m) => { throw new RuleError(m); };

// ------------------------------------------------------------------------------------------
// helpers
// ------------------------------------------------------------------------------------------
const P = (s, id) => s.players[id];
const mk = (s, type) => ({ id: 'c' + (s.nextCardId++), type });
const aliveIds = (s) => s.order.filter((id) => s.players[id].alive);
const deadIds = (s) => s.order.filter((id) => !s.players[id].alive && !s.players[id].left);
const nm = (s, id) => (s.players[id] ? s.players[id].name : '?');
const cname = (type) => (CARDS[type] ? CARDS[type].name : type);
const hasType = (p, type) => p.hand.some((c) => c.type === type);
const cardsOf = (p) => p.hand.length + p.crown.length;

function emit(s, name, data = {}, to = null) { s.outbox.push({ name, data, to }); }
function log(s, text, kind = 'info') {
  s.log.push({ t: s.clock, text, kind });
  if (s.log.length > 80) s.log.shift();
}
function touchDeck(s) { for (const k of Object.keys(s.private)) s.private[k].peek = null; }
function setPeek(s, pid, kind, cards) {
  s.private[pid] = s.private[pid] || {};
  s.private[pid].peek = { kind, cards: cards.map((c) => ({ type: c.type, faceUp: !!c.faceUp })), at: s.clock };
  emit(s, 'future_seen', { kind, cards: s.private[pid].peek.cards }, pid);
}
function shuffleDeck(s) { shuffle(s.deck); touchDeck(s); }

function nextAlive(s, fromId, dir = s.direction) {
  const n = s.order.length;
  const i = s.order.indexOf(fromId);
  for (let k = 1; k <= n; k++) {
    const id = s.order[(((i + dir * k) % n) + n) % n];
    if (s.players[id].alive) return id;
  }
  return fromId;
}
function ringFrom(s, startId) {
  const n = s.order.length;
  const i = s.order.indexOf(startId);
  const out = [];
  for (let k = 0; k < n; k++) out.push(s.order[(((i + s.direction * k) % n) + n) % n]);
  return out;
}

// ------------------------------------------------------------------------------------------
// creation
// ------------------------------------------------------------------------------------------
function createGame({ gameId, roomId, players, plan, rules = {}, now = Date.now(), startIndex }) {
  const s = {
    id: gameId, roomId, version: 0, status: 'active', clock: now, startedAt: now, endedAt: null,
    seq: 0, nextCardId: 1, elimCount: 0,
    rules: { ...DEFAULT_RULES, ...rules, zombie: !!plan.flags.zombie, goodvsevil: !!plan.flags.goodvsevil, nsfw: !!plan.flags.nsfw },
    cardTypes: plan.cardTypes.slice(),
    order: players.map((p) => p.id), direction: 1,
    players: {}, deck: [], discard: [], removed: [], stash: [],
    playmat: { godcat: !!plan.playmat, devilcat: !!plan.playmat },
    barkingFront: null,
    turn: null, window: null, prompt: null, interrupts: [], pendingEnd: null,
    private: {}, log: [], outbox: [], lastReveal: null,
    stats: { cardsPlayed: {}, plays: [], eliminations: [], revivals: 0 },
    winnerId: null, summary: null,
  };
  for (const pl of players) {
    s.players[pl.id] = {
      id: pl.id, name: pl.name, avatar: pl.avatar, alive: true, hand: [], crown: [],
      front: { barking: null, takenBy: null, ittCard: null },
      diedWith: null, eliminationOrder: null, connected: true, disconnectedAt: null,
      stats: { played: 0, drawn: 0 },
    };
    s.private[pl.id] = { peek: null };
  }
  // pool
  let pool = [];
  for (const [t, n] of Object.entries(plan.pool)) for (let i = 0; i < n; i++) pool.push(mk(s, t));
  shuffle(pool);
  const towers = pool.filter((c) => c.type === 'tower_of_power');
  pool = pool.filter((c) => c.type !== 'tower_of_power');
  for (const id of s.order) {
    s.players[id].hand = [mk(s, 'defuse'), ...pool.splice(0, plan.handSize)];
  }
  if (plan.stash) s.stash = pool.splice(0, plan.stash);
  const deck = [...pool, ...towers];
  for (let i = 0; i < plan.ek; i++) deck.push(mk(s, 'exploding_kitten'));
  for (let i = 0; i < plan.imploding; i++) { const c = mk(s, 'imploding_kitten'); c.faceUp = false; deck.push(c); }
  for (let i = 0; i < plan.deckDefuse; i++) deck.push(mk(s, 'defuse'));
  s.deck = shuffle(deck);
  const idx = Number.isInteger(startIndex) ? startIndex : randInt(s.order.length);
  log(s, 'The deck is shuffled. Hands are dealt. Good luck!', 'system');
  startTurn(s, s.order[idx], 1, false);
  return s;
}

// ------------------------------------------------------------------------------------------
// turns
// ------------------------------------------------------------------------------------------
function startTurn(s, pid, remaining, stacked) {
  s.pendingEnd = null;
  s.turn = {
    playerId: pid, remaining, stacked: !!stacked, startedAt: s.clock,
    deadline: s.rules.turnMs ? s.clock + s.rules.turnMs : null,
  };
  emit(s, 'turn_changed', { playerId: pid, remaining });
  log(s, `${nm(s, pid)}'s turn${remaining > 1 ? ` (${remaining} turns)` : ''}.`, 'turn');
}
function passTurn(s, toId, remaining) { startTurn(s, toId, remaining, remaining > 1); }

function applyEnd(s) {
  const e = s.pendingEnd;
  s.pendingEnd = null;
  const cur = s.turn.playerId;
  const curP = s.players[cur];
  if (!curP.alive) { passTurn(s, nextAlive(s, cur), 1); return; }
  if (e.mode === 'one') {
    s.turn.remaining -= 1;
    if (s.turn.remaining > 0) startTurn(s, cur, s.turn.remaining, true);
    else passTurn(s, nextAlive(s, cur), 1);
  } else if (e.mode === 'all') {
    passTurn(s, nextAlive(s, cur), 1);
  } else if (e.mode === 'attack') {
    const target = e.targetId && s.players[e.targetId] && s.players[e.targetId].alive ? e.targetId : nextAlive(s, cur);
    const total = (s.turn.stacked ? s.turn.remaining : 0) + e.n;
    passTurn(s, target, total);
    log(s, `${nm(s, target)} must take ${total} turns in a row!`, 'attack');
  }
}

/** Progress the machine until it needs input. */
function advance(s) {
  for (let guard = 0; guard < 60; guard++) {
    if (s.status !== 'active') return;
    enforceHeld(s);
    if (s.window) return;
    if (s.prompt) {
      const pp = s.players[s.prompt.playerId];
      const deadOk = s.prompt.type === 'pick' || s.prompt.type === 'explosion';
      if (pp && (pp.alive || deadOk)) return;
      s.prompt = null; // actor vanished
    }
    if (s.interrupts.length) {
      s.prompt = s.interrupts.shift();
      s.prompt.id = 'p' + (++s.seq);
      s.prompt.expiresAt = promptTimeout(s, s.prompt);
      return;
    }
    if (aliveIds(s).length <= 1) { endGame(s); return; }
    if (s.pendingEnd) { applyEnd(s); continue; }
    if (!s.players[s.turn.playerId].alive) { passTurn(s, nextAlive(s, s.turn.playerId), 1); continue; }
    return;
  }
}

function endGame(s) {
  if (s.status !== 'active') return;
  const alive = aliveIds(s);
  s.status = 'ended';
  s.endedAt = s.clock;
  s.winnerId = alive[0] || null;
  s.window = null; s.prompt = null; s.interrupts = []; s.pendingEnd = null;
  s.summary = summarize(s);
  if (s.winnerId) {
    log(s, `${nm(s, s.winnerId)} is the last cat standing and WINS!`, 'win');
    emit(s, 'player_won', { playerId: s.winnerId, name: nm(s, s.winnerId) });
  }
  emit(s, 'game_ended', { summary: s.summary });
}

function summarize(s) {
  const elim = s.stats.eliminations.map((e) => ({ ...e, name: nm(s, e.playerId) }));
  return {
    gameId: s.id, roomId: s.roomId, winnerId: s.winnerId, winnerName: s.winnerId ? nm(s, s.winnerId) : null,
    durationMs: (s.endedAt || s.clock) - s.startedAt,
    players: s.order.map((id) => ({ id, name: nm(s, id), avatar: s.players[id].avatar, alive: s.players[id].alive, played: s.players[id].stats.played, drawn: s.players[id].stats.drawn })),
    eliminationOrder: elim,
    cardsPlayed: s.stats.cardsPlayed,
    revivals: s.stats.revivals,
  };
}

// ------------------------------------------------------------------------------------------
// elimination / revival / explosions
// ------------------------------------------------------------------------------------------
function explosionPrompt(s, pid, card, source) {
  return { type: 'explosion', playerId: pid, card, source, noInsert: source === 'devilcat' || source === 'barking' };
}
function explosionOptions(s, pr) {
  const p = s.players[pr.playerId];
  const isEK = pr.card && pr.card.type === 'exploding_kitten';
  return {
    defuse: hasType(p, 'defuse') || hasType(p, 'godcat'),
    zombie: s.rules.zombie && hasType(p, 'zombie_kitten'),
    hold: pr.source === 'draw' && isEK && hasType(p, 'streaking_kitten') && !p.hand.some((c) => c.type === 'exploding_kitten'),
  };
}

function eliminate(s, pid, killer, cause) {
  const p = s.players[pid];
  if (!p || !p.alive) return;
  p.alive = false;
  p.eliminationOrder = ++s.elimCount;
  const realKiller = killer && killer.id && (killer.type === 'exploding_kitten') ? killer : null;
  if (killer && killer.id && killer.type === 'imploding_kitten') s.removed.push(killer);
  p.diedWith = realKiller;
  if (!s.rules.zombie) { s.discard.push(...p.hand); p.hand = []; }
  // a kitten held by a Streaking Kitten goes back into the pile with its owner out, otherwise it would vanish from the game
  const heldEK = p.hand.filter((c) => c.type === 'exploding_kitten');
  if (heldEK.length) { p.hand = p.hand.filter((c) => c.type !== 'exploding_kitten'); s.deck.push(...heldEK); s.deck = shuffle(s.deck); touchDeck(s); }
  if (p.crown.length) { s.discard.push(...p.crown); p.crown = []; }
  if (p.front.barking) { s.discard.push(p.front.barking); p.front.barking = null; s.barkingFront = null; }
  if (p.front.takenBy) { if (p.front.ittCard) s.discard.push(p.front.ittCard); p.front.takenBy = null; p.front.ittCard = null; }
  for (const o of Object.values(s.players)) {
    if (o.front.takenBy === pid) { if (o.front.ittCard) s.discard.push(o.front.ittCard); o.front.takenBy = null; o.front.ittCard = null; }
  }
  s.stats.eliminations.push({ playerId: pid, order: p.eliminationOrder, cause, at: s.clock });
  emit(s, 'player_eliminated', { playerId: pid, name: p.name, cause, order: p.eliminationOrder });
  log(s, `${p.name} was eliminated${cause === 'imploding' ? ' by the Imploding Kitten' : cause === 'devilcat' ? ' by Devilcat' : cause === 'barking' ? ' by a Barking Kitten' : ''}!`, 'death');
}

/** Called after ANY hand change: a Streaking-held kitten without its Streaking Kitten explodes. */
function enforceHeld(s) {
  for (const id of s.order) {
    const p = s.players[id];
    if (!p.alive) continue;
    const i = p.hand.findIndex((c) => c.type === 'exploding_kitten');
    if (i >= 0 && !hasType(p, 'streaking_kitten')) {
      const [card] = p.hand.splice(i, 1);
      log(s, `${p.name} lost the Streaking Kitten – the held Exploding Kitten goes off!`, 'explosion');
      emit(s, 'explosion_triggered', { playerId: id, kind: 'exploding_kitten', source: 'dropped' });
      s.interrupts.push(explosionPrompt(s, id, card, 'dropped'));
    }
  }
}

function giveCard(s, fromId, toId, card) {
  const to = s.players[toId];
  if (card.type === 'exploding_kitten' && to.alive) {
    log(s, `${to.name} was handed an Exploding Kitten!`, 'explosion');
    emit(s, 'explosion_triggered', { playerId: toId, kind: 'exploding_kitten', source: 'stolen' });
    s.interrupts.push(explosionPrompt(s, toId, card, 'stolen'));
  } else {
    to.hand.push(card);
  }
}

function resolveDrawn(s, pid, card, source) {
  const p = s.players[pid];
  if (!p.alive) { s.discard.push(card); return; }
  if (card.type === 'imploding_kitten') {
    emit(s, 'explosion_triggered', { playerId: pid, kind: 'imploding_kitten', source });
    if (card.faceUp) { log(s, `${p.name} drew the face-up Imploding Kitten!`, 'explosion'); eliminate(s, pid, card, 'imploding'); return; }
    card.faceUp = true;
    log(s, `${p.name} drew the Imploding Kitten! It goes back FACE-UP.`, 'explosion');
    s.interrupts.push({ type: 'insert', playerId: pid, items: [card], context: 'imploding', watchers: [] });
    return;
  }
  if (card.type === 'exploding_kitten') {
    log(s, `${p.name} drew an Exploding Kitten!`, 'explosion');
    emit(s, 'explosion_triggered', { playerId: pid, kind: 'exploding_kitten', source });
    s.interrupts.push(explosionPrompt(s, pid, card, source === 'stolen_draw' ? 'stolen' : 'draw'));
    return;
  }
  p.hand.push(card);
  emit(s, 'card_drawn', { playerId: pid, card: { id: card.id, type: card.type } }, pid);
}

function deliverDrawn(s, pid, card) {
  const p = s.players[pid];
  p.stats.drawn++;
  emit(s, 'card_drawn', { playerId: pid, public: true });
  if (p.front.takenBy) {
    const thief = p.front.takenBy;
    if (p.front.ittCard) s.discard.push(p.front.ittCard);
    p.front.takenBy = null; p.front.ittCard = null;
    log(s, `${nm(s, thief)} snatched ${p.name}'s drawn card with I'll Take That!`, 'steal');
    emit(s, 'card_drawn', { playerId: pid, card: { id: card.id, type: card.type }, handedTo: thief }, pid);
    resolveDrawn(s, thief, card, 'stolen_draw');
  } else {
    resolveDrawn(s, pid, card, 'draw');
  }
}

function drawFor(s, pid, where) {
  if (!s.deck.length) {
    const reuse = s.discard.filter((c) => !['godcat', 'devilcat'].includes(c.type));
    s.discard = s.discard.filter((c) => !reuse.includes(c));
    s.deck = shuffle(reuse);
    log(s, 'The draw pile ran dry – the discard pile is reshuffled.', 'system');
    // Sudden death: if every kitten left in play is being held by a Streaking Kitten, the game could never end.
    if (!s.deck.some((c) => c.type === 'exploding_kitten' || c.type === 'imploding_kitten')) {
      for (const q of Object.values(s.players)) {
        if (!q.alive) continue;
        const i = q.hand.findIndex((c) => c.type === 'exploding_kitten');
        if (i >= 0) {
          const [k] = q.hand.splice(i, 1);
          s.deck.push(k);
          log(s, `${q.name}'s held kitten wriggles free and is shuffled back into the draw pile!`, 'system');
        }
      }
      s.deck = shuffle(s.deck);
    }
  }
  if (!s.deck.length) { log(s, 'There are no cards left to draw.', 'system'); return false; }
  const card = where === 'bottom' ? s.deck.pop() : s.deck.shift();
  touchDeck(s);
  deliverDrawn(s, pid, card);
  return true;
}

// ------------------------------------------------------------------------------------------
// card playing
// ------------------------------------------------------------------------------------------
function canNopeNow(s) {
  return s.order.some((id) => {
    const p = s.players[id];
    return (p.alive || s.rules.zombie) && hasType(p, 'nope');
  });
}

function sameTitle(cards) {
  const types = cards.map((c) => c.type);
  const nonFeral = types.filter((t) => t !== 'feral_cat');
  if (nonFeral.length === types.length) return types.every((t) => t === types[0]);
  return nonFeral.every((t) => CARDS[t].kind === 'cat' && t === nonFeral[0]);
}

function removeFromHand(p, cards) { p.hand = p.hand.filter((c) => !cards.includes(c)); }

function checkPlayer(s, p) {
  if (!(p.alive || s.rules.zombie)) bad('Eliminated players cannot play cards.');
}

function doPlay(s, pid, a) {
  const p = s.players[pid];
  if (s.window) bad('An action is pending – you can only Nope it right now.');
  const ids = Array.isArray(a.cardIds) ? [...new Set(a.cardIds.map(String))].slice(0, 6) : [];
  if (!ids.length) bad('Select a card first.');
  const cards = ids.map((id) => p.hand.find((c) => c.id === id));
  if (cards.some((c) => !c)) bad('You do not hold that card.');

  // Clairvoyance is a reaction to an insert prompt
  if (cards.length === 1 && cards[0].type === 'clairvoyance') return playClairvoyance(s, p, cards[0]);
  if (s.prompt) bad('Resolve the current choice first.');
  checkPlayer(s, p);

  if (cards.length === 1) return playSingle(s, p, cards[0], a);
  return playCombo(s, p, cards, a);
}

function playClairvoyance(s, p, card) {
  checkPlayer(s, p);
  const pr = s.prompt;
  if (!pr || pr.type !== 'insert' || pr.playerId === p.id) bad('Clairvoyance can only be played while someone is hiding a kitten.');
  removeFromHand(p, [card]);
  s.discard.push(card);
  pr.watchers = pr.watchers || [];
  if (!pr.watchers.includes(p.id)) pr.watchers.push(p.id);
  log(s, `${p.name} plays Clairvoyance and watches the kitten go in.`, 'play');
  emit(s, 'card_played', { playerId: p.id, cards: ['clairvoyance'] });
  return { ok: true };
}

function requireFx(s, p, fx, a) {
  switch (fx.kind) {
    case 'attack_dead': if (!deadIds(s).length) bad('Needs at least one eliminated player.'); break;
    case 'grave_robber': if (!deadIds(s).some((id) => eligiblePick(s, id, 'deck_shuffle').length)) bad('No eliminated player has cards to shuffle in.'); break;
    case 'armageddon': if (!(s.playmat.godcat && s.playmat.devilcat)) bad('Godcat and Devilcat must both be on the playmat.'); break;
    case 'bury': if (!s.deck.length) bad('The draw pile is empty.'); if (p.front.takenBy) bad("You can't Bury while an I'll Take That is stuck on you."); break;
    case 'draw_bottom': case 'raising_heck': if (!s.deck.length) bad('The draw pile is empty.'); break;
    case 'swap': if (s.deck.length < 2) bad('Not enough cards in the pile.'); break;
    case 'tower': if (!s.stash.length) bad('The Tower of Power stash is already taken.'); break;
    default: break;
  }
}

function checkTarget(s, p, d, targetId, fx) {
  if (d.target === 'player') {
    const t = s.players[targetId];
    if (!t || !t.alive || t.id === p.id) bad('Choose a living opponent as the target.');
    if (fx.kind === 'favor' && cardsOf(t) === 0) bad('That player has no cards to give.');
    if (fx.kind === 'itt' && t.front.takenBy) bad("That player already has an I'll Take That on them.");
  } else if (d.target === 'dead') {
    const t = s.players[targetId];
    if (!t || t.alive) bad('Choose an eliminated player.');
    if (!deadIds(s).length) bad('There are no eliminated players.');
  }
}

function recordPlay(s, p, types) {
  p.stats.played += types.length;
  for (const t of types) s.stats.cardsPlayed[t] = (s.stats.cardsPlayed[t] || 0) + 1;
  if (s.stats.plays.length < 600) s.stats.plays.push({ playerId: p.id, types, at: s.clock });
  if (s.turn && s.turn.playerId === p.id && s.rules.turnMs) s.turn.deadline = s.clock + s.rules.turnMs;
}

function openWindow(s, p, fx, label, cardTypes) {
  if (!canNopeNow(s)) { execFx(s, fx); return; }
  s.window = { id: 'w' + (++s.seq), actorId: p.id, label, cardTypes, fx, nopes: [], expiresAt: s.clock + s.rules.windowMs };
}

function playSingle(s, p, card, a) {
  let type = card.type;
  let viaGod = false;
  if (type === 'godcat') {
    const as = String(a.asCard || '');
    const gd = CARDS[as];
    if (!gd || !gd.godOk || !s.cardTypes.includes(as)) bad('Godcat cannot be played as that card.');
    type = as; viaGod = true;
  }
  const d = CARDS[type];
  if (!d) bad('Unknown card.');
  if (d.play === 'never') bad(`${d.name} cannot be played directly.`);
  if (d.play === 'combo') bad(`${d.name} only works in a pair, triple or five-card combo. Select more cards.`);
  if (d.play === 'turn') {
    if (s.turn.playerId !== p.id || !p.alive) bad("It isn't your turn.");
    if (s.pendingEnd) bad('Your turn is already ending.');
  }
  if (type === 'barking_kitten') return playBarking(s, p, card, a);
  const fx = { ...d.fx, actorId: p.id, targetId: a.targetId || null, cardType: type };
  if (!fx.kind) bad('That card has no effect.');
  checkTarget(s, p, d, a.targetId, fx);
  requireFx(s, p, fx, a);
  removeFromHand(p, [card]);
  if (viaGod) { s.playmat.godcat = true; } else s.discard.push(card);
  recordPlay(s, p, [viaGod ? 'godcat' : type]);
  log(s, `${p.name} plays ${viaGod ? `Godcat as ${d.name}` : d.name}${fx.targetId ? ` on ${nm(s, fx.targetId)}` : ''}.`, 'play');
  emit(s, 'card_played', { playerId: p.id, cards: [viaGod ? 'godcat' : type], asCard: viaGod ? type : null, targetId: fx.targetId });
  if (d.nopeable === false) execFx(s, fx);
  else openWindow(s, p, fx, d.name, [type]);
  return { ok: true };
}

function playCombo(s, p, cards, a) {
  if (s.turn.playerId !== p.id || !p.alive) bad("It isn't your turn.");
  if (s.pendingEnd) bad('Your turn is already ending.');
  const n = cards.length;
  if (![2, 3, 5].includes(n)) bad('Combos need 2, 3 or 5 cards.');
  if (cards.some((c) => !CARDS[c.type].comboOk)) bad('One of those cards cannot be used in a combo.');
  const fx = { actorId: p.id, targetId: a.targetId || null };
  if (n === 2 || n === 3) {
    if (!sameTitle(cards)) bad('Combo cards must have the same title (Feral Cats are wild for cat cards).');
    const t = s.players[a.targetId];
    if (!t || !t.alive || t.id === p.id) bad('Choose a living opponent as the target.');
    if (cardsOf(t) === 0) bad('That player has no cards.');
    if (n === 2) fx.kind = 'pair';
    else {
      const named = String(a.named || '');
      if (!CARDS[named] || named === 'exploding_kitten' || !s.cardTypes.includes(named)) bad('Name a card that exists in this deck.');
      fx.kind = 'triple'; fx.named = named;
    }
  } else {
    const types = cards.map((c) => c.type);
    if (new Set(types).size !== 5) bad('A five-card combo needs five DIFFERENT cards.');
    if (!s.discard.some((c) => !['exploding_kitten', 'streaking_kitten'].includes(c.type))) bad('The discard pile is empty.');
    fx.kind = 'five';
  }
  removeFromHand(p, cards);
  s.discard.push(...cards);
  recordPlay(s, p, cards.map((c) => c.type));
  const label = n === 2 ? 'Pair' : n === 3 ? 'Three of a kind' : 'Five-card combo';
  log(s, `${p.name} plays a ${label}${fx.targetId ? ` on ${nm(s, fx.targetId)}` : ''}.`, 'play');
  emit(s, 'card_played', { playerId: p.id, cards: cards.map((c) => c.type), targetId: fx.targetId, combo: label });
  openWindow(s, p, fx, label, cards.map((c) => c.type));
  return { ok: true };
}

function playBarking(s, p, card, a) {
  const front = s.barkingFront;
  const twin = p.hand.find((c) => c.type === 'barking_kitten' && c.id !== card.id);
  let targetId = null;
  if (twin || (front && front.playerId === p.id)) {
    const t0 = s.players[a.targetId];
    if (!t0 || !t0.alive || t0.id === p.id) bad('You hold both Barking Kittens – choose a living opponent as the victim.');
  }
  removeFromHand(p, [card]);
  emit(s, 'card_played', { playerId: p.id, cards: ['barking_kitten'] });
  recordPlay(s, p, ['barking_kitten']);
  if (twin || (front && front.playerId === p.id)) {
    const t = s.players[a.targetId];
    targetId = t.id;
    s.discard.push(card);
    if (twin) { removeFromHand(p, [twin]); s.discard.push(twin); }
    if (front && front.playerId === p.id) { s.discard.push(front.card); p.front.barking = null; s.barkingFront = null; }
  } else if (front) {
    targetId = front.playerId;
    s.discard.push(card, front.card);
    s.players[front.playerId].front.barking = null; s.barkingFront = null;
  } else {
    const holder = s.order.map((id) => s.players[id]).find((o) => o.alive && o.id !== p.id && o.hand.some((c) => c.type === 'barking_kitten'));
    if (holder) {
      const tw = holder.hand.find((c) => c.type === 'barking_kitten');
      removeFromHand(holder, [tw]);
      s.discard.push(card, tw);
      targetId = holder.id;
    } else {
      p.front.barking = card; s.barkingFront = { playerId: p.id, card };
      log(s, `${p.name} puts a Barking Kitten face-up on the table and calls for its twin...`, 'play');
      return { ok: true };
    }
  }
  log(s, `Barking Kittens! ${nm(s, targetId)} must Defuse or explode.`, 'explosion');
  emit(s, 'explosion_triggered', { playerId: targetId, kind: 'barking_kitten', source: 'barking' });
  s.interrupts.push(explosionPrompt(s, targetId, { id: null, type: 'barking_kitten' }, 'barking'));
  return { ok: true };
}

function doNope(s, pid, a) {
  const p = s.players[pid];
  if (!s.window) bad('There is nothing to Nope.');
  checkPlayer(s, p);
  const card = (a.cardId && p.hand.find((c) => c.id === a.cardId && c.type === 'nope')) || p.hand.find((c) => c.type === 'nope');
  if (!card) bad('You have no Nope card.');
  removeFromHand(p, [card]);
  s.discard.push(card);
  s.window.nopes.push({ playerId: pid, cardId: card.id });
  s.window.expiresAt = s.clock + s.rules.windowMs;
  recordPlay(s, p, ['nope']);
  const yup = s.window.nopes.length % 2 === 0;
  log(s, `${p.name} plays ${yup ? 'a Nope on the Nope – YUP!' : `Nope on ${s.window.label}!`}`, 'nope');
  emit(s, 'card_played', { playerId: pid, cards: ['nope'], nope: true, count: s.window.nopes.length });
  return { ok: true };
}

function resolveWindow(s) {
  const w = s.window;
  if (!w) return;
  s.window = null;
  if (w.nopes.length % 2 === 1) {
    log(s, `${w.label} was Noped and is lost.`, 'nope');
    emit(s, 'action_noped', { actorId: w.actorId, label: w.label });
    return;
  }
  execFx(s, w.fx);
}

// ------------------------------------------------------------------------------------------
// effects
// ------------------------------------------------------------------------------------------
function takeFrom(s, victim) {
  let src = victim.crown.length ? victim.crown : victim.hand;
  if (!src.length) return null;
  const i = randInt(src.length);
  const [c] = src.splice(i, 1);
  return c;
}

function eligiblePick(s, id, dest) {
  const p = s.players[id];
  return p.hand.filter((c) => (dest.startsWith('deck') ? c.type !== 'godcat' : true));
}

function startPick(s, o) {
  const q = o.queue.filter((id) => eligiblePick(s, id, o.dest).length > 0);
  if (!q.length) { finishPick(s, o); return; }
  const first = q.shift();
  s.interrupts.push({
    type: 'pick', playerId: first, purpose: o.purpose, queue: q, dest: o.dest, toId: o.toId || null,
    actorId: o.actorId, collected: o.collected || [], text: o.text,
  });
}
function finishPick(s, o) {
  if (o.dest === 'deck_shuffle') {
    if (o.collected && o.collected.length) { s.deck.push(...o.collected); shuffleDeck(s); emit(s, 'deck_shuffled', {}); }
    log(s, 'The draw pile was shuffled.', 'system');
  }
  if (o.dest === 'deck_top') touchDeck(s);
}

function execFx(s, fx) {
  const actor = s.players[fx.actorId];
  switch (fx.kind) {
    case 'attack': {
      if (fx.targeted && !(s.players[fx.targetId] && s.players[fx.targetId].alive)) { log(s, 'The target is gone – nothing happens.'); break; }
      s.pendingEnd = { mode: 'attack', n: fx.n, targetId: fx.targeted ? fx.targetId : null };
      break;
    }
    case 'attack_dead': {
      const n = 3 * deadIds(s).length;
      if (!n) { log(s, 'No one is dead – nothing happens.'); break; }
      s.pendingEnd = { mode: 'attack', n, targetId: null };
      break;
    }
    case 'personal_attack':
      s.turn.remaining += 2; s.turn.stacked = true;
      log(s, `${actor.name} will take ${s.turn.remaining} turns in a row!`, 'attack');
      break;
    case 'end': s.pendingEnd = { mode: fx.mode }; break;
    case 'reverse':
      s.direction *= -1;
      log(s, 'Play order reversed!', 'play');
      s.pendingEnd = { mode: 'one' };
      break;
    case 'shuffle': shuffleDeck(s); emit(s, 'deck_shuffled', {}); log(s, 'The draw pile was shuffled.'); break;
    case 'see': setPeek(s, actor.id, 'see', s.deck.slice(0, fx.n)); break;
    case 'alter': case 'share': {
      const n = Math.min(fx.n, s.deck.length);
      if (!n) break;
      setPeek(s, actor.id, fx.kind, s.deck.slice(0, n));
      s.interrupts.push({ type: 'reorder', playerId: actor.id, n, share: fx.kind === 'share' });
      break;
    }
    case 'reveal': {
      const cards = s.deck.slice(0, fx.n).map((c) => ({ type: c.type, faceUp: !!c.faceUp }));
      s.lastReveal = { cards, at: s.clock, by: actor.id };
      log(s, `The top cards are revealed: ${cards.map((c) => cname(c.type)).join(', ') || 'nothing'}.`, 'reveal');
      emit(s, 'future_revealed', { by: actor.id, cards });
      break;
    }
    case 'favor': {
      const t = s.players[fx.targetId];
      if (!t.alive || cardsOf(t) === 0) { log(s, 'Nothing to give.'); break; }
      if (t.crown.length) {
        const c = takeFrom(s, t);
        giveCard(s, t.id, actor.id, c);
        log(s, `${actor.name} took a random card from ${t.name}'s crown.`, 'steal');
      } else {
        startPick(s, { purpose: 'favor', queue: [t.id], dest: 'player', toId: actor.id, actorId: actor.id, text: `Give a card to ${actor.name}` });
      }
      break;
    }
    case 'pair': case 'triple': {
      const t = s.players[fx.targetId];
      if (!t.alive || cardsOf(t) === 0) { log(s, 'The target has no cards.'); break; }
      let c;
      if (fx.kind === 'triple' && !t.crown.length) {
        const i = t.hand.findIndex((x) => x.type === fx.named);
        if (i < 0) { log(s, `${t.name} does not have ${cname(fx.named)}. The combo fizzles.`, 'steal'); break; }
        [c] = t.hand.splice(i, 1);
      } else if (fx.kind === 'pair' && !t.crown.length) {
        // Blind steal: the thief picks a face-down card from the target's hand, in the target's order.
        s.interrupts.push({ type: 'blind_pick', playerId: actor.id, targetId: t.id, actorId: actor.id });
        break;
      } else c = takeFrom(s, t);
      log(s, `${actor.name} stole ${fx.kind === 'triple' ? cname(c.type) : 'a random card'} from ${t.name}.`, 'steal');
      emit(s, 'card_stolen', { from: t.id, to: actor.id });
      emit(s, 'card_drawn', { playerId: actor.id, card: { id: c.id, type: c.type }, stolenFrom: t.id }, actor.id);
      giveCard(s, t.id, actor.id, c);
      break;
    }
    case 'five': {
      const candidates = s.discard.filter((c) => !['exploding_kitten', 'streaking_kitten'].includes(c.type));
      if (!candidates.length) break;
      s.interrupts.push({ type: 'discard_pick', playerId: actor.id });
      break;
    }
    case 'draw_bottom':
      s.pendingEnd = { mode: 'one' };
      drawFor(s, actor.id, 'bottom');
      break;
    case 'raising_heck': {
      if (!s.deck.length) break;
      const card = s.deck.pop();
      touchDeck(s);
      s.pendingEnd = { mode: 'one' };
      s.interrupts.push({ type: 'raising_heck', playerId: actor.id, card });
      emit(s, 'private_reveal', { kind: 'bottom', card: { type: card.type, faceUp: !!card.faceUp } }, actor.id);
      break;
    }
    case 'bury': {
      if (!s.deck.length) break;
      const card = s.deck.shift();
      touchDeck(s);
      s.pendingEnd = { mode: 'one' };
      emit(s, 'private_reveal', { kind: 'bury', card: { type: card.type, faceUp: !!card.faceUp } }, actor.id);
      s.interrupts.push({ type: 'insert', playerId: actor.id, items: [card], context: 'bury', watchers: [] });
      break;
    }
    case 'swap': {
      if (s.deck.length < 2) break;
      const last = s.deck.length - 1;
      [s.deck[0], s.deck[last]] = [s.deck[last], s.deck[0]];
      touchDeck(s);
      log(s, 'The top and bottom cards swapped places.');
      break;
    }
    case 'garbage':
      startPick(s, { purpose: 'garbage', queue: ringFrom(s, actor.id).filter((id) => s.players[id].alive), dest: 'deck_shuffle', actorId: actor.id, text: 'Feed one card into the draw pile' });
      break;
    case 'potluck':
      startPick(s, { purpose: 'potluck', queue: ringFrom(s, actor.id).filter((id) => s.players[id].alive), dest: 'deck_top', actorId: actor.id, text: 'Put one card on TOP of the draw pile' });
      break;
    case 'itt': {
      const t = s.players[fx.targetId];
      if (!t.alive || t.front.takenBy) break;
      t.front.takenBy = actor.id;
      t.front.ittCard = null;
      log(s, `${t.name} now has an I'll Take That stuck on them – their next draw goes to ${actor.name}!`, 'steal');
      break;
    }
    case 'tower': {
      if (!s.stash.length) break;
      actor.crown = s.stash; s.stash = [];
      log(s, `${actor.name} puts on the Tower of Power crown (${actor.crown.length} stash cards).`, 'play');
      break;
    }
    case 'feed_dead': {
      const t = s.players[fx.targetId];
      startPick(s, { purpose: 'feed_dead', queue: ringFrom(s, actor.id).filter((id) => s.players[id].alive && id !== actor.id), dest: 'player', toId: t.id, actorId: actor.id, text: `Feed ${t.name}: give one card` });
      break;
    }
    case 'grave_robber':
      startPick(s, { purpose: 'grave_robber', queue: deadIds(s), dest: 'deck_shuffle', actorId: actor.id, text: 'Shuffle one card into the draw pile' });
      break;
    case 'armageddon': {
      const t = s.players[fx.targetId];
      if (!t.alive || !(s.playmat.godcat && s.playmat.devilcat)) { log(s, 'Armageddon fizzles.'); break; }
      s.playmat.godcat = false; s.playmat.devilcat = false;
      const actorGets = rand() < 0.5 ? 'godcat' : 'devilcat';
      s.pendingEnd = { mode: 'one' };
      emit(s, 'private_reveal', { kind: 'armageddon', actorGets, targetGets: actorGets === 'godcat' ? 'devilcat' : 'godcat' }, actor.id);
      log(s, `ARMAGEDDON! ${actor.name} dealt Godcat and Devilcat face-down: one for themselves, one for ${t.name}.`, 'explosion');
      s.interrupts.push({ type: 'armageddon_choice', playerId: t.id, actorId: actor.id, actorGets });
      break;
    }
    default: bad('Effect not implemented: ' + fx.kind);
  }
}

// ------------------------------------------------------------------------------------------
// player responses
// ------------------------------------------------------------------------------------------
function applyInsert(s, pr, pos) {
  s.prompt = null;
  const [card, ...rest] = pr.items;
  if (pr.context === 'imploding') card.faceUp = true;
  s.deck.splice(pos, 0, card);
  touchDeck(s);
  emit(s, 'kitten_inserted', { playerId: pr.playerId, context: pr.context });
  log(s, `${nm(s, pr.playerId)} secretly slides a card back into the pile.`, 'play');
  for (const w of pr.watchers || []) emit(s, 'clairvoyance_reveal', { playerId: pr.playerId, position: pos, deckSize: s.deck.length, card: card.type }, w);
  if (rest.length) s.interrupts.unshift({ ...pr, id: undefined, items: rest });
}

function doInsert(s, pid, a) {
  const pr = s.prompt;
  if (!pr || pr.type !== 'insert' || pr.playerId !== pid) bad('Nothing to insert right now.');
  const pos = Number(a.position);
  if (!Number.isInteger(pos) || pos < 0 || pos > s.deck.length) bad('Invalid position.');
  applyInsert(s, pr, pos);
  return { ok: true };
}

function doDefuse(s, pid, a) {
  const pr = s.prompt;
  if (!pr || pr.type !== 'explosion' || pr.playerId !== pid) bad('You are not facing an explosion.');
  const p = s.players[pid];
  const opt = explosionOptions(s, pr);
  const mode = a.mode || 'defuse';
  const isKitten = pr.card && pr.card.id && pr.card.type === 'exploding_kitten';
  if (mode === 'defuse') {
    if (!opt.defuse) bad('You have no Defuse card.');
    let used = p.hand.find((c) => c.type === 'defuse');
    let viaGod = false;
    if (!used) { used = p.hand.find((c) => c.type === 'godcat'); viaGod = true; }
    removeFromHand(p, [used]);
    if (viaGod) s.playmat.godcat = true; else s.discard.push(used);
    s.prompt = null;
    recordPlay(s, p, [viaGod ? 'godcat' : 'defuse']);
    log(s, `${p.name} ${viaGod ? 'uses Godcat as a Defuse' : 'plays Defuse'}!`, 'defuse');
    emit(s, 'defuse_used', { playerId: pid, viaGodcat: viaGod, source: pr.source });
    if (!pr.noInsert && isKitten) s.interrupts.unshift({ type: 'insert', playerId: pid, items: [pr.card], context: 'defuse', watchers: [] });
    return { ok: true };
  }
  if (mode === 'hold') {
    if (!opt.hold) bad('You cannot hold this kitten.');
    s.prompt = null;
    p.hand.push(pr.card);
    log(s, `${p.name} survives… but is acting suspiciously smug.`, 'defuse');
    emit(s, 'defuse_used', { playerId: pid, streaking: true });
    return { ok: true };
  }
  if (mode === 'zombie') {
    if (!opt.zombie) bad('You have no Zombie Kitten.');
    const z = p.hand.find((c) => c.type === 'zombie_kitten');
    removeFromHand(p, [z]);
    s.discard.push(z);
    s.prompt = null;
    recordPlay(s, p, ['zombie_kitten']);
    log(s, `${p.name} plays a Zombie Kitten!`, 'defuse');
    emit(s, 'defuse_used', { playerId: pid, zombie: true });
    const items = !pr.noInsert && isKitten ? [pr.card] : [];
    const dead = deadIds(s).filter((id) => id !== pid);
    if (dead.length) s.interrupts.unshift({ type: 'revive', playerId: pid, options: dead, items });
    else if (items.length) s.interrupts.unshift({ type: 'insert', playerId: pid, items, context: 'zombie', watchers: [] });
    return { ok: true };
  }
  if (mode === 'accept') {
    s.prompt = null;
    eliminate(s, pid, pr.card, pr.source === 'devilcat' ? 'devilcat' : pr.source === 'barking' ? 'barking' : 'exploding');
    return { ok: true };
  }
  bad('Unknown choice.');
}

function doChooseTarget(s, pid, a) {
  const pr = s.prompt;
  if (!pr || pr.playerId !== pid || pr.type !== 'revive') bad('No target is needed right now.');
  if (!pr.options.includes(a.targetId)) bad('Choose one of the eliminated players.');
  s.prompt = null;
  const t = s.players[a.targetId];
  t.alive = true; t.eliminationOrder = null;
  s.stats.revivals++;
  const items = [...pr.items];
  if (t.diedWith) { items.push(t.diedWith); t.diedWith = null; }
  log(s, `${t.name} rises from the dead!`, 'revive');
  emit(s, 'player_revived', { playerId: t.id, by: pid });
  if (items.length) s.interrupts.unshift({ type: 'insert', playerId: pid, items, context: 'zombie', watchers: [] });
  return { ok: true };
}

/** Reorder your own hand (matters for blind steals). */
function doArrange(s, pid, a) {
  const p = s.players[pid];
  const ids = Array.isArray(a.cardIds) ? a.cardIds.map(String) : [];
  if (ids.length !== p.hand.length || new Set(ids).size !== ids.length) bad('Send every card in your hand once.');
  const byId = new Map(p.hand.map((c) => [c.id, c]));
  if (!ids.every((id) => byId.has(id))) bad('That is not your hand.');
  p.hand = ids.map((id) => byId.get(id));
  return { ok: true };
}

function doChooseCard(s, pid, a) {
  const pr = s.prompt;
  if (!pr || pr.playerId !== pid) bad('There is nothing to choose right now.');
  const p = s.players[pid];
  switch (pr.type) {
    case 'reorder': {
      const n = Math.min(pr.n, s.deck.length);
      const top = s.deck.slice(0, n);
      const ids = Array.isArray(a.cardIds) ? a.cardIds.map(String) : [];
      if (ids.length !== n || new Set(ids).size !== n || !top.every((c) => ids.includes(c.id))) bad('Send all revealed cards in your chosen order.');
      const byId = new Map(top.map((c) => [c.id, c]));
      s.deck.splice(0, n, ...ids.map((id) => byId.get(id)));
      touchDeck(s);
      s.prompt = null;
      setPeek(s, pid, 'altered', s.deck.slice(0, n));
      log(s, `${p.name} rearranges the top cards.`, 'play');
      if (pr.share) {
        const nx = nextAlive(s, pid);
        if (nx !== pid) {
          emit(s, 'future_seen', { kind: 'shared', from: pid, cards: s.deck.slice(0, n).map((c) => ({ type: c.type, faceUp: !!c.faceUp })) }, nx);
          log(s, `${nm(s, nx)} is shown the top cards.`, 'reveal');
        }
      }
      return { ok: true };
    }
    case 'blind_pick': {
      const t = s.players[pr.targetId];
      s.prompt = null;
      if (!t || !t.alive || !t.hand.length) { log(s, 'There was nothing left to steal.', 'steal'); return { ok: true }; }
      const idx = Number(a.position);
      if (!Number.isInteger(idx) || idx < 0 || idx >= t.hand.length) { s.prompt = pr; bad('Pick one of their cards.'); }
      const [c] = t.hand.splice(idx, 1);
      log(s, `${p.name} picked a face-down card from ${t.name}.`, 'steal');
      emit(s, 'card_stolen', { from: t.id, to: p.id, index: idx });
      emit(s, 'card_drawn', { playerId: p.id, card: { id: c.id, type: c.type }, stolenFrom: t.id }, p.id);
      emit(s, 'card_lost', { card: { id: c.id, type: c.type }, to: p.id }, t.id);
      giveCard(s, t.id, p.id, c);
      return { ok: true };
    }
    case 'pick': {
      const id = String((a.cardIds && a.cardIds[0]) || a.cardId || '');
      const cand = eligiblePick(s, pid, pr.dest);
      const card = cand.find((c) => c.id === id);
      if (!card) bad('Pick one of your own cards.');
      s.prompt = null;
      removeFromHand(p, [card]);
      if (pr.dest === 'player') giveCard(s, pid, pr.toId, card);
      else if (pr.dest === 'deck_top') { s.deck.unshift(card); touchDeck(s); }
      else pr.collected.push(card);
      emit(s, 'card_given', { from: pid, to: pr.toId || null, purpose: pr.purpose });
      log(s, pr.purpose === 'favor' ? `${p.name} hands over a card to ${nm(s, pr.toId)}.` : `${p.name} contributes a card.`, 'play');
      startPick(s, { purpose: pr.purpose, queue: pr.queue, dest: pr.dest, toId: pr.toId, actorId: pr.actorId, collected: pr.collected, text: pr.text });
      return { ok: true };
    }
    case 'raising_heck': {
      const choice = a.choice === 'top' ? 'top' : 'keep';
      s.prompt = null;
      if (choice === 'top') { s.deck.unshift(pr.card); touchDeck(s); log(s, `${p.name} puts the bottom card on top of the pile.`); }
      else { log(s, `${p.name} keeps the bottom card.`); deliverDrawn(s, pid, pr.card); }
      return { ok: true };
    }
    case 'armageddon_choice': {
      const swap = a.choice === 'swap';
      s.prompt = null;
      const actorHas = swap ? (pr.actorGets === 'godcat' ? 'devilcat' : 'godcat') : pr.actorGets;
      const targetHas = actorHas === 'godcat' ? 'devilcat' : 'godcat';
      const godId = actorHas === 'godcat' ? pr.actorId : pid;
      const devilId = actorHas === 'godcat' ? pid : pr.actorId;
      log(s, `${p.name} ${swap ? 'SWAPS' : 'keeps'} the card. Godcat → ${nm(s, godId)}, Devilcat → ${nm(s, devilId)}!`, 'explosion');
      emit(s, 'armageddon_result', { godId, devilId, swapped: swap });
      s.players[godId].hand.push(mk(s, 'godcat'));
      s.playmat.devilcat = true;
      emit(s, 'explosion_triggered', { playerId: devilId, kind: 'devilcat', source: 'devilcat' });
      s.interrupts.push(explosionPrompt(s, devilId, { id: null, type: 'devilcat' }, 'devilcat'));
      return { ok: true };
    }
    case 'discard_pick': {
      const id = String((a.cardIds && a.cardIds[0]) || a.cardId || '');
      const i = s.discard.findIndex((c) => c.id === id && !['exploding_kitten', 'streaking_kitten'].includes(c.type));
      if (i < 0) bad('Pick a card from the discard pile.');
      const [c] = s.discard.splice(i, 1);
      p.hand.push(c);
      s.prompt = null;
      log(s, `${p.name} rummages through the discard pile and takes ${cname(c.type)}.`, 'steal');
      return { ok: true };
    }
    default: bad('There is nothing to choose right now.');
  }
}

function doDraw(s, pid) {
  const p = s.players[pid];
  if (s.window) bad('An action is pending.');
  if (s.prompt) bad('Resolve the current choice first.');
  if (s.turn.playerId !== pid || !p.alive) bad("It isn't your turn.");
  if (s.pendingEnd) bad('Your turn is already ending.');
  s.pendingEnd = { mode: 'one' };
  drawFor(s, pid, 'top');
  return { ok: true };
}

// ------------------------------------------------------------------------------------------
// public API
// ------------------------------------------------------------------------------------------
function act(s, pid, action, now) {
  if (now) s.clock = now;
  try {
    if (s.status !== 'active') return { ok: false, error: 'The game is over.' };
    if (!s.players[pid]) return { ok: false, error: 'You are not in this game.' };
    if (s.paused && action.type !== 'arrange_hand') return { ok: false, error: 'The game is paused.' };
    let res;
    switch (action.type) {
      case 'play_card': res = doPlay(s, pid, action); break;
      case 'draw_card': res = doDraw(s, pid); break;
      case 'nope_action': res = doNope(s, pid, action); break;
      case 'use_defuse': res = doDefuse(s, pid, action); break;
      case 'insert_explosion': res = doInsert(s, pid, action); break;
      case 'choose_target': res = doChooseTarget(s, pid, action); break;
      case 'choose_card': res = doChooseCard(s, pid, action); break;
      case 'arrange_hand': res = doArrange(s, pid, action); break;
      default: return { ok: false, error: 'Unknown action.' };
    }
    advance(s);
    s.version++;
    return { ok: true, ...(res || {}) };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    throw e;
  }
}

/** A player leaving mid-game forfeits: eliminated for good (cannot be revived). */
function forfeit(s, pid, now) {
  if (now) s.clock = now;
  const p = s.players[pid];
  if (!p || s.status !== 'active') return;
  p.left = true;
  if (p.alive) { eliminate(s, pid, null, 'left'); }
  advance(s);
  s.version++;
}

function setConnected(s, pid, connected, now) {
  const p = s.players[pid];
  if (!p) return;
  if (now) s.clock = now;
  p.connected = connected;
  p.disconnectedAt = connected ? null : s.clock;
}

/** How long a prompt may wait. Short for explosions so nobody is held up. */
function promptTimeout(s, pr) {
  if (!s.rules.promptMs) return null;
  let ms = s.rules.promptMs;
  if (pr.type === 'explosion') {
    const o = explosionOptions(s, pr);
    ms = o.defuse || o.zombie || o.hold ? Math.min(ms, EXPLOSION_CHOICE_MS) : EXPLOSION_AUTO_MS; // no way out: resolve itself
  } else if (pr.type === 'insert') ms = Math.min(ms, INSERT_MS);
  return s.clock + ms;
}

function promptDeadline(s, pr) {
  const p = s.players[pr.playerId];
  let d = pr.expiresAt;
  if (p && !p.connected && p.disconnectedAt != null) {
    const g = p.disconnectedAt + s.rules.graceMs;
    d = d == null ? g : Math.min(d, g);
  }
  return d;
}
function turnDeadline(s) {
  const p = s.players[s.turn.playerId];
  let d = s.turn.deadline;
  if (p && !p.connected && p.disconnectedAt != null) {
    const g = p.disconnectedAt + s.rules.graceMs;
    d = d == null ? g : Math.min(d, g);
  }
  return d;
}
/** Next time tick() must be called (ms epoch) or null. */
function nextDeadline(s) {
  if (s.status !== 'active') return null;
  if (s.paused) return s.paused.autoAt;
  if (s.window) return s.window.expiresAt;
  if (s.prompt) return promptDeadline(s, s.prompt);
  return turnDeadline(s);
}

function autoPrompt(s) {
  const pr = s.prompt;
  const pid = pr.playerId;
  const p = s.players[pid];
  let a;
  switch (pr.type) {
    case 'explosion': {
      const o = explosionOptions(s, pr);
      a = { mode: o.defuse ? 'defuse' : o.hold ? 'hold' : o.zombie ? 'zombie' : 'accept' };
      return act(s, pid, { type: 'use_defuse', ...a });
    }
    case 'insert': return act(s, pid, { type: 'insert_explosion', position: randInt(s.deck.length + 1) });
    case 'reorder': return act(s, pid, { type: 'choose_card', cardIds: s.deck.slice(0, Math.min(pr.n, s.deck.length)).map((c) => c.id) });
    case 'blind_pick': return act(s, pid, { type: 'choose_card', position: randInt(Math.max(1, s.players[pr.targetId].hand.length)) });
    case 'pick': {
      const cand = eligiblePick(s, pid, pr.dest);
      return act(s, pid, { type: 'choose_card', cardIds: [cand[randInt(cand.length)].id] });
    }
    case 'raising_heck': return act(s, pid, { type: 'choose_card', choice: ['exploding_kitten', 'imploding_kitten'].includes(pr.card.type) ? 'top' : 'keep' });
    case 'armageddon_choice': return act(s, pid, { type: 'choose_card', choice: rand() < 0.5 ? 'swap' : 'keep' });
    case 'revive': return act(s, pid, { type: 'choose_target', targetId: pr.options[randInt(pr.options.length)] });
    case 'discard_pick': {
      const c = s.discard.filter((x) => !['exploding_kitten', 'streaking_kitten'].includes(x.type));
      return act(s, pid, { type: 'choose_card', cardIds: [c[randInt(c.length)].id] });
    }
    default: s.prompt = null; return { ok: true };
  }
}

/** Resolve whatever has timed out. Returns true when state changed. */
/** Freeze every countdown. Remaining times are stored and restored on resume. */
function pauseGame(s, byId, now) {
  if (s.status !== 'active' || s.paused) return { ok: false, error: 'Nothing to pause.' };
  s.clock = now;
  const rem = {};
  if (s.window) rem.window = Math.max(0, s.window.expiresAt - now);
  if (s.prompt && s.prompt.expiresAt != null) rem.prompt = Math.max(0, s.prompt.expiresAt - now);
  if (s.turn && s.turn.deadline != null) rem.turn = Math.max(0, s.turn.deadline - now);
  s.paused = { by: byId, at: now, autoAt: now + PAUSE_MAX_MS, rem };
  log(s, `${nm(s, byId)} paused the game.`, 'system');
  s.version++;
  return { ok: true };
}
function resumeGame(s, now) {
  if (!s.paused) return { ok: false, error: 'The game is not paused.' };
  const { rem, at, by } = s.paused;
  const gap = now - at;
  s.clock = now;
  if (rem.window != null && s.window) s.window.expiresAt = now + rem.window;
  if (rem.prompt != null && s.prompt) s.prompt.expiresAt = now + rem.prompt;
  if (rem.turn != null && s.turn) s.turn.deadline = now + rem.turn;
  for (const p of Object.values(s.players)) if (p.disconnectedAt != null) p.disconnectedAt += gap;
  s.paused = null;
  log(s, 'The game continues.', 'system');
  s.version++;
  return { ok: true };
}

/** Let the engine resolve the current prompt on a bot's behalf (same logic as a timeout). */
function autoResolve(s, now) {
  if (s.status !== 'active' || s.paused || !s.prompt) return false;
  if (now) s.clock = now;
  autoPrompt(s);
  advance(s);
  s.version++;
  return true;
}

function tick(s, now) {
  if (s.status !== 'active') return false;
  s.clock = now;
  if (s.paused) { if (now >= s.paused.autoAt) { resumeGame(s, now); s.version++; return true; } return false; }
  let changed = false;
  if (s.window) {
    if (now >= s.window.expiresAt) { resolveWindow(s); changed = true; }
  } else if (s.prompt) {
    const d = promptDeadline(s, s.prompt);
    if (d != null && now >= d) { autoPrompt(s); changed = true; }
  } else {
    const d = turnDeadline(s);
    if (d != null && now >= d) {
      const pid = s.turn.playerId;
      log(s, `${nm(s, pid)} ran out of time and draws automatically.`, 'system');
      const r = act(s, pid, { type: 'draw_card' }, now);
      if (!r.ok) { s.pendingEnd = { mode: 'one' }; }
      changed = true;
    }
  }
  if (changed) { advance(s); s.version++; }
  return changed;
}

// ------------------------------------------------------------------------------------------
// views
// ------------------------------------------------------------------------------------------
function publicPlayer(s, p) {
  return {
    id: p.id, name: p.name, avatar: p.avatar, alive: p.alive,
    status: !p.alive ? 'eliminated' : p.connected ? 'playing' : 'disconnected',
    connected: p.connected,
    handCount: p.hand.length, crown: p.crown.length,
    barking: !!p.front.barking, takenBy: p.front.takenBy,
    eliminationOrder: p.eliminationOrder,
    hasEK: p.diedWith ? true : false,
    isTurn: s.turn && s.turn.playerId === p.id && s.status === 'active',
  };
}

function promptLabel(s, pr) {
  const n = nm(s, pr.playerId);
  switch (pr.type) {
    case 'explosion': return `${n} must deal with an explosion!`;
    case 'insert': return `${n} is hiding a card in the pile…`;
    case 'reorder': return `${n} is rearranging the future…`;
    case 'pick': return pr.text ? `${n}: ${pr.text}` : `${n} is choosing a card…`;
    case 'raising_heck': return `${n} is deciding about the bottom card…`;
    case 'armageddon_choice': return `${n} must keep or swap the mystery card!`;
    case 'revive': return `${n} chooses who to bring back…`;
    case 'blind_pick': return `${n} is picking a face-down card from ${nm(s, pr.targetId)}…`;
    case 'discard_pick': return `${n} is digging through the discard pile…`;
    default: return '';
  }
}

function promptView(s, pr, viewerId) {
  const base = { id: pr.id, type: pr.type, playerId: pr.playerId, label: promptLabel(s, pr), expiresAt: promptDeadline(s, pr), yours: pr.playerId === viewerId };
  if (pr.playerId !== viewerId) {
    if (pr.type === 'insert') base.canWatch = true;
    return base;
  }
  switch (pr.type) {
    case 'explosion': base.card = { type: pr.card.type }; base.source = pr.source; base.options = explosionOptions(s, pr); break;
    case 'insert': base.card = { type: pr.items[0].type, faceUp: !!pr.items[0].faceUp || pr.context === 'imploding' }; base.deckSize = s.deck.length; base.remaining = pr.items.length; base.context = pr.context; break;
    case 'reorder': base.cards = s.deck.slice(0, Math.min(pr.n, s.deck.length)).map((c) => ({ id: c.id, type: c.type, faceUp: !!c.faceUp })); base.share = !!pr.share; break;
    case 'pick': base.purpose = pr.purpose; base.toId = pr.toId; base.text = pr.text; base.candidates = eligiblePick(s, viewerId, pr.dest).map((c) => c.id); break;
    case 'raising_heck': base.card = { type: pr.card.type, faceUp: !!pr.card.faceUp }; break;
    case 'armageddon_choice': base.actorId = pr.actorId; break;
    case 'revive': base.options = pr.options; break;
    case 'blind_pick': base.targetId = pr.targetId; base.count = s.players[pr.targetId].hand.length; break;
    case 'discard_pick': base.candidates = s.discard.filter((c) => !['exploding_kitten', 'streaking_kitten'].includes(c.type)).map((c) => ({ id: c.id, type: c.type })); break;
    default: break;
  }
  return base;
}

/** The ONLY function that produces client-facing game state. Never include deck order/other hands. */
function viewFor(s, viewerId) {
  const me = s.players[viewerId];
  const top = s.deck[0];
  return {
    id: s.id, roomId: s.roomId, version: s.version, status: s.status, serverNow: s.clock,
    rules: { zombie: s.rules.zombie, goodvsevil: s.rules.goodvsevil, nsfw: s.rules.nsfw, windowMs: s.rules.windowMs, turnMs: s.rules.turnMs },
    order: s.order, direction: s.direction, cardTypes: s.cardTypes,
    players: s.order.map((id) => publicPlayer(s, s.players[id])),
    deckCount: s.deck.length,
    kittensLeft: s.deck.filter((c) => c.type === 'exploding_kitten' || c.type === 'imploding_kitten').length,
    topFaceUp: !!(top && top.faceUp),
    discardCount: s.discard.length,
    discardTop: s.discard.slice(-6).map((c) => c.type),
    playmat: s.playmat,
    stashCount: s.stash.length,
    barkingFront: s.barkingFront ? s.barkingFront.playerId : null,
    paused: s.paused ? { by: s.paused.by, byName: nm(s, s.paused.by), autoAt: s.paused.autoAt } : null,
    turn: s.turn ? { playerId: s.turn.playerId, remaining: s.turn.remaining, deadline: turnDeadline(s), pending: !!s.pendingEnd } : null,
    window: s.window ? { id: s.window.id, actorId: s.window.actorId, label: s.window.label, cards: s.window.cardTypes, nopes: s.window.nopes.length, expiresAt: s.window.expiresAt } : null,
    prompt: s.prompt ? promptView(s, s.prompt, viewerId) : null,
    lastReveal: s.lastReveal,
    log: s.log.slice(-40),
    winnerId: s.winnerId,
    summary: s.summary,
    you: me ? {
      id: me.id,
      hand: me.hand.map((c) => ({ id: c.id, type: c.type })),
      peek: s.private[viewerId] ? s.private[viewerId].peek : null,
      alive: me.alive,
    } : null,
  };
}

function snapshot(s) { return JSON.parse(JSON.stringify({ ...s, outbox: [] })); }
function restore(json) { const s = JSON.parse(JSON.stringify(json)); s.outbox = []; return s; }
function drainOutbox(s) { const o = s.outbox; s.outbox = []; return o; }

// ------------------------------------------------------------------------------------------
// test helpers (not used by the server)
// ------------------------------------------------------------------------------------------
const testing = {
  setHand: (s, pid, types) => { s.players[pid].hand = types.map((t) => mk(s, t)); },
  setDeck: (s, types) => { s.deck = types.map((t) => { const c = mk(s, t); if (t === 'imploding_kitten') c.faceUp = false; return c; }); },
  setTurn: (s, pid, remaining = 1, stacked = false) => { s.turn.playerId = pid; s.turn.remaining = remaining; s.turn.stacked = stacked; },
  mk, P, resolveWindow: (s) => { resolveWindow(s); advance(s); }, advance, eliminate, aliveIds, deadIds,
};

module.exports = {
  createGame, act, tick, autoResolve, pauseGame, resumeGame, forfeit, viewFor, snapshot, restore, drainOutbox, setConnected, nextDeadline,
  setRng, shuffle, testing, DEFAULT_RULES, summarize, endGame, advance,
};
