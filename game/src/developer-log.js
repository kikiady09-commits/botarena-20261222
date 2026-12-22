// developer-log.js — JSON export and import of a full duel log.
// exportDuelLogJson(log) serialises seed, bots, all 30 orders, both legs
// (every bid, winner, capacity and score) and the log hash.
// importDuelLogJson(text) validates and returns a log the replay screen
// can step through, so a duel can be shared as one JSON file.

import { hashDuelLog } from './duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== 'botarena-duel-log/v1') {
    throw new Error('Not a botarena-duel-log/v1 file.');
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    throw new Error('Duel log must hold exactly 30 orders.');
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2
      || log.legs.some((leg) => !Array.isArray(leg.entries) || leg.entries.length !== 30)) {
    throw new Error('Duel log must hold two legs of 30 orders (seats swapped).');
  }
  const recomputed = hashDuelLog(log);
  if (log.hash && log.hash !== recomputed) {
    throw new Error('Log hash mismatch: file says ' + log.hash
      + ', contents hash to ' + recomputed + '.');
  }
  log.hash = recomputed;
  return log;
}

export function downloadDuelLogJson(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'botarena-duel-' + log.seed + '-' + log.hash.slice(0, 8) + '.json';
  link.click();
  URL.revokeObjectURL(url);
}
