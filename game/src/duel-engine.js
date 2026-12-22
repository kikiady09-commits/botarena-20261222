// duel-engine.js — the sealed-bid duel rules, exactly as briefed.
// 30 orders (1-5 units, ceiling 8-28), 24 capacity per bot per leg,
// cost 3/unit, a bid is valid only above cost, at or under the ceiling,
// and within remaining capacity. Lowest valid bid wins; equal bids go to
// Seat 1 (fixed priority). The same 30 orders are then replayed with the
// seats swapped and capacity reset. Same seed + same bots = same log.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function seedToInt(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(state) {
  let a = state >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ordersFromSeed(seed) {
  const rand = mulberry32(seedToInt('botarena-orders:' + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const ceiling = 8 + Math.floor(rand() * 21);
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling
    && order.size <= capacityLeft;
}

function explainOrder(entry, nameOf) {
  const { bidSeat1, bidSeat2, validSeat1, validSeat2, winnerSeat, order } = entry;
  if (winnerSeat === null) {
    return 'No valid bid — order unfilled. A bid must beat cost '
      + order.cost + ' and stay at or under ceiling ' + order.ceiling + '.';
  }
  const winnerBid = winnerSeat === 1 ? bidSeat1 : bidSeat2;
  const loserBid = winnerSeat === 1 ? bidSeat2 : bidSeat1;
  const loserValid = winnerSeat === 1 ? validSeat2 : validSeat1;
  const winnerName = nameOf(winnerSeat === 1 ? entry.seat1Id : entry.seat2Id);
  if (!loserValid) {
    return winnerName + ' wins with the only valid bid (' + winnerBid
      + '); the other side ' + (loserBid === null ? 'passed' : 'bid ' + loserBid + ', invalid')
      + '. Profit ' + (winnerBid - order.cost) + '.';
  }
  if (winnerBid === loserBid) {
    return 'Equal bids at ' + winnerBid + ' — fixed Seat 1 priority gives it to '
      + winnerName + '. Profit ' + (winnerBid - order.cost) + '.';
  }
  return winnerName + ' underbids ' + loserBid + ' with ' + winnerBid
    + ' (lowest valid bid wins). Profit ' + (winnerBid - order.cost) + '.';
}

// One leg: seat1Bot and seat2Bot play the 30 orders once.
export function playLeg(seed, orders, seat1Bot, seat2Bot, leg) {
  const cap = { [seat1Bot.id]: START_CAPACITY, [seat2Bot.id]: START_CAPACITY };
  const score = { [seat1Bot.id]: 0, [seat2Bot.id]: 0 };
  const wins = { [seat1Bot.id]: 0, [seat2Bot.id]: 0 };
  const entries = [];
  for (const order of orders) {
    const visible = (bot, seat) => ({
      duelSeed: seed, leg, seat,
      orderIndex: order.index, ordersLeft: ORDERS_PER_LEG - order.index,
      orderSize: order.size, ceiling: order.ceiling, cost: order.cost,
      capacityLeft: cap[bot.id], ownScore: score[bot.id],
    });
    const raw1 = seat1Bot.bid(visible(seat1Bot, 1));
    const raw2 = seat2Bot.bid(visible(seat2Bot, 2));
    const bidSeat1 = raw1 === 'pass' || raw1 == null ? null : raw1;
    const bidSeat2 = raw2 === 'pass' || raw2 == null ? null : raw2;
    const validSeat1 = isValidBid(bidSeat1, order, cap[seat1Bot.id]);
    const validSeat2 = isValidBid(bidSeat2, order, cap[seat2Bot.id]);
    let winnerSeat = null;
    if (validSeat1 && validSeat2) winnerSeat = bidSeat1 <= bidSeat2 ? 1 : 2;
    else if (validSeat1) winnerSeat = 1;
    else if (validSeat2) winnerSeat = 2;
    let profit = 0;
    if (winnerSeat !== null) {
      const winner = winnerSeat === 1 ? seat1Bot : seat2Bot;
      const winningBid = winnerSeat === 1 ? bidSeat1 : bidSeat2;
      profit = winningBid - order.cost;
      cap[winner.id] -= order.size;
      score[winner.id] += profit;
      wins[winner.id] += 1;
    }
    const entry = {
      leg, orderIndex: order.index, order,
      seat1Id: seat1Bot.id, seat2Id: seat2Bot.id,
      bidSeat1, bidSeat2, validSeat1, validSeat2,
      winnerSeat,
      winnerId: winnerSeat === null ? null : (winnerSeat === 1 ? seat1Bot.id : seat2Bot.id),
      profit,
      capacityAfter: { ...cap }, scoreAfter: { ...score },
    };
    entry.why = explainOrder(entry, (id) => (id === seat1Bot.id ? seat1Bot.name : seat2Bot.name));
    entries.push(entry);
  }
  return { leg, seat1Id: seat1Bot.id, seat2Id: seat2Bot.id, entries, score, wins, capacityLeft: cap };
}

// A full duel: leg 1 as seated, leg 2 with seats swapped, capacity reset.
export function runDuel(seed, botA, botB) {
  const orders = ordersFromSeed(seed);
  const legs = [
    playLeg(seed, orders, botA, botB, 1),
    playLeg(seed, orders, botB, botA, 2),
  ];
  const totals = {
    [botA.id]: legs[0].score[botA.id] + legs[1].score[botA.id],
    [botB.id]: legs[0].score[botB.id] + legs[1].score[botB.id],
  };
  const winnerId = totals[botA.id] === totals[botB.id] ? null
    : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  const log = {
    format: 'botarena-duel-log/v1', seed: String(seed),
    botA: botA.id, botB: botB.id, orders, legs, totals, winnerId,
    tiePriority: 'Seat 1 wins equal bids',
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function hashDuelLog(log) {
  const canonical = JSON.stringify({
    seed: log.seed, botA: log.botA, botB: log.botB, orders: log.orders,
    legs: log.legs.map((l) => l.entries.map((e) => [
      e.bidSeat1, e.bidSeat2, e.winnerId, e.profit,
    ])),
    totals: log.totals,
  });
  let h1 = 2166136261 >>> 0;
  let h2 = 42424242 >>> 0;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2654435761);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0')
    + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function flatEntries(log) {
  return log.legs.flatMap((leg) => leg.entries);
}
