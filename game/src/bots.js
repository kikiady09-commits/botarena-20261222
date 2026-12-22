// bots.js — the bot interface and the six deterministic built-in bots.
// A bot is a plain object: { id, name, tagline, colour, bid(state) }.
// bid(state) receives only what a bot may see — orderSize, ceiling, cost,
// capacityLeft, ordersLeft, seat, leg, duelSeed, ownScore — and returns an
// integer bid or 'pass'. Add a bot by pushing one more object like these
// into builtinBots; the arena, league and comparison pick it up at once.

import { mulberry32, seedToInt } from './duel-engine.js';

export const botInterfaceExample = `// A BotArena bot: visible state in, integer bid or 'pass' out.
export const myBot = {
  id: 'my-bot', name: 'My Bot',
  bid(state) {
    // state: { orderSize, ceiling, cost, capacityLeft,
    //          ordersLeft, seat, leg, duelSeed, ownScore }
    if (state.orderSize > state.capacityLeft) return 'pass';
    const bid = state.cost + 2 * state.orderSize;
    return bid <= state.ceiling ? bid : 'pass';
  },
};`;

function clampBid(state, wanted) {
  if (state.orderSize > state.capacityLeft) return 'pass';
  const bid = Math.min(wanted, state.ceiling);
  return bid > state.cost ? bid : 'pass';
}

// Sprint: bids cost + 1, wins volume, earns a point at a time.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', colour: '#ffb454',
  tagline: 'Bids cost + 1. Wins almost everything, earns almost nothing.',
  bid(state) { return clampBid(state, state.cost + 1); },
};

// Marge: only plays when the margin per unit is fat, and asks for it.
export const margeBot = {
  id: 'marge', name: 'Marge', colour: '#ff6b9d',
  tagline: 'Asks cost + 3 per unit; passes on thin orders.',
  bid(state) {
    if (state.ceiling - state.cost < 2 * state.orderSize) return 'pass';
    return clampBid(state, state.cost + 3 * state.orderSize);
  },
};

// Taktik: prices scarcity — capacity left against orders left.
export const taktikBot = {
  id: 'taktik', name: 'Taktik', colour: '#4dd8ff',
  tagline: 'Adapts margin to remaining capacity and orders left.',
  bid(state) {
    if (state.orderSize > state.capacityLeft) return 'pass';
    const slack = state.ceiling - state.cost;
    if (slack < 1) return 'pass';
    const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft);
    const late = state.ordersLeft <= 6;
    let share = scarcity > 1.4 ? 0.18 : scarcity > 0.8 ? 0.34 : 0.55;
    if (late && state.capacityLeft > state.ordersLeft) share = 0.1;
    if (state.orderSize >= 4 && scarcity < 0.7 && !late) return 'pass';
    return clampBid(state, state.cost + Math.max(1, Math.round(slack * share)));
  },
};

// Zufall-fix: pseudo-random margin, but seeded — same duel, same bids.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', colour: '#b79cff',
  tagline: 'Seeded pseudo-random margin. Chaotic, never irreproducible.',
  bid(state) {
    if (state.orderSize > state.capacityLeft) return 'pass';
    const slack = state.ceiling - state.cost;
    if (slack < 1) return 'pass';
    const rand = mulberry32(seedToInt(
      'zufall:' + state.duelSeed + ':' + state.leg + ':' + state.orderIndex + ':' + state.seat,
    ));
    if (rand() < 0.12) return 'pass';
    return clampBid(state, state.cost + 1 + Math.floor(rand() * slack));
  },
};

// Kalkül v1 / v2: the version-comparison pair shipped for developers.
export const kalkuelV1Bot = {
  id: 'kalkuel-v1', name: 'Kalkül v1', colour: '#7ee787',
  tagline: 'Version 1: flat cost + 2 per unit, no questions asked.',
  bid(state) { return clampBid(state, state.cost + 2 * state.orderSize); },
};

export const kalkuelV2Bot = {
  id: 'kalkuel-v2', name: 'Kalkül v2', colour: '#2ee6a8',
  tagline: 'Version 2: asks cost + 3 per unit, shades 1 in Seat 1, skips traps.',
  bid(state) {
    if (state.orderSize > state.capacityLeft) return 'pass';
    const slack = state.ceiling - state.cost;
    if (slack < 1) return 'pass';
    if (state.orderSize >= 5 && state.ordersLeft > 10 && slack < 8) return 'pass';
    const shaded = state.cost + 3 * state.orderSize - (state.seat === 1 ? 1 : 0);
    return clampBid(state, Math.max(state.cost + 1, shaded));
  },
};

export const builtinBots = [
  sprintBot, margeBot, taktikBot, zufallFixBot, kalkuelV1Bot, kalkuelV2Bot,
];

export function botById(id) {
  return builtinBots.find((b) => b.id === id) || builtinBots[0];
}
