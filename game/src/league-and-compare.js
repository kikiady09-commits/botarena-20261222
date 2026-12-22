// league-and-compare.js — round-robin leaderboard (every pair, both seat
// orders, 3 league points a win and 1 a draw) and the version comparison
// (bot X vs bot Y against the same three opponents on the same seeds,
// with every order whose result changed listed).

import { runDuel, flatEntries } from './duel-engine.js';

export function runRoundRobinLeaderboard(bots, seedBase = 'league-2026') {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, won: 0, drawn: 0, lost: 0,
    leaguePoints: 0, totalScore: 0, ordersWon: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      const a = bots[i];
      const b = bots[j];
      const seed = seedBase + ':' + [a.id, b.id].sort().join('-vs-');
      const log = runDuel(seed, a, b);
      duels.push(log);
      const rowA = table.get(a.id);
      const rowB = table.get(b.id);
      rowA.played += 1; rowB.played += 1;
      rowA.totalScore += log.totals[a.id];
      rowB.totalScore += log.totals[b.id];
      rowA.ordersWon += flatEntries(log).filter((e) => e.winnerId === a.id).length;
      rowB.ordersWon += flatEntries(log).filter((e) => e.winnerId === b.id).length;
      if (log.winnerId === null) {
        rowA.drawn += 1; rowB.drawn += 1;
        rowA.leaguePoints += 1; rowB.leaguePoints += 1;
      } else if (log.winnerId === a.id) {
        rowA.won += 1; rowB.lost += 1; rowA.leaguePoints += 3;
      } else {
        rowB.won += 1; rowA.lost += 1; rowB.leaguePoints += 3;
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, averageScore: r.totalScore / Math.max(1, r.played) }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints
      || y.averageScore - x.averageScore || x.bot.name.localeCompare(y.bot.name));
  return { rows, duels };
}

function outcomeFor(entry, botId) {
  if (entry.winnerId === botId) return 'won +' + entry.profit;
  if (entry.winnerId === null) return 'unfilled';
  return 'lost';
}

export function compareBotVersions(botX, botY, opponents, seedBase = 'compare-2026') {
  const matches = opponents.map((opponent) => {
    const seed = seedBase + ':' + opponent.id;
    const logX = runDuel(seed, botX, opponent);
    const logY = runDuel(seed, botY, opponent);
    const changedOrders = [];
    const entriesX = flatEntries(logX);
    const entriesY = flatEntries(logY);
    for (let k = 0; k < entriesX.length; k++) {
      const ex = entriesX[k];
      const ey = entriesY[k];
      const outX = outcomeFor(ex, botX.id);
      const outY = outcomeFor(ey, botY.id);
      if (outX !== outY) {
        changedOrders.push({
          leg: ex.leg, orderIndex: ex.orderIndex,
          size: ex.order.size, ceiling: ex.order.ceiling,
          opponent: opponent.name, outcomeX: outX, outcomeY: outY,
        });
      }
    }
    return {
      opponent, seed, logX, logY,
      scoreX: logX.totals[botX.id], scoreY: logY.totals[botY.id],
      oppVsX: logX.totals[opponent.id], oppVsY: logY.totals[opponent.id],
      diff: logY.totals[botY.id] - logX.totals[botX.id],
      changedOrders,
    };
  });
  return {
    botX, botY, matches,
    totalX: matches.reduce((s, m) => s + m.scoreX, 0),
    totalY: matches.reduce((s, m) => s + m.scoreY, 0),
    changedOrders: matches.flatMap((m) => m.changedOrders),
  };
}
