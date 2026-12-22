// app.js — BotArena screens, all driven by the real duel engine:
// renderArenaScreen (live duel), renderReplayScreen (seed + log hash,
// step every order, why it was won/lost), renderLeaderboardScreen
// (round-robin), renderVersionComparisonScreen (X vs Y, same opponents
// and seeds, changed orders), renderDeveloperScreen (bot interface,
// JSON export/import of the full duel log).

import { runDuel, flatEntries, START_CAPACITY } from './duel-engine.js';
import { builtinBots, botById, botInterfaceExample } from './bots.js';
import { runRoundRobinLeaderboard, compareBotVersions } from './league-and-compare.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLogJson } from './developer-log.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const state = {
  screen: shot === 'replay' ? 'replay'
    : shot === 'league' ? 'league'
    : shot === 'compare' ? 'compare'
    : shot === 'developer' ? 'developer' : 'arena',
  botA: 'taktik', botB: 'sprint', seed: params.get('seed') || '20261222',
  step: shot === 'replay' ? 41 : 18, playing: false, timer: null,
  replaySeed: params.get('seed') || '20261222',
  replayA: 'taktik', replayB: 'sprint', importedLog: null,
  compareX: 'kalkuel-v1', compareY: 'kalkuel-v2',
  message: '',
};
let leagueCache = null;

const $screen = document.getElementById('screen');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function botOptions(selected) {
  return builtinBots.map((b) => '<option value="' + b.id + '"'
    + (b.id === selected ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('');
}

function seedHashBanner(log, big) {
  return '<div class="seed-hash">'
    + '<div><div class="k">DUEL SEED</div><div class="v ' + (big ? 'big' : '') + '">'
    + esc(log.seed) + '</div></div>'
    + '<div><div class="k">DUEL-LOG HASH</div><div class="v hash ' + (big ? 'big' : '') + '">#'
    + log.hash.slice(0, 12) + '</div></div>'
    + '<div class="note">Same seed + same bots always rebuild this exact log. '
    + 'Equal bids go to Seat 1 (fixed priority).</div></div>';
}

function bidFor(entry, botId) {
  if (entry.seat1Id === botId) return { bid: entry.bidSeat1, valid: entry.validSeat1, seat: 1 };
  return { bid: entry.bidSeat2, valid: entry.validSeat2, seat: 2 };
}

function botCard(bot, entry, log, revealed) {
  const mine = entry ? bidFor(entry, bot.id) : null;
  const capLeft = revealed && entry ? entry.capacityAfter[bot.id] : START_CAPACITY;
  const legScore = revealed && entry ? entry.scoreAfter[bot.id] : 0;
  const won = revealed && entry && entry.winnerId === bot.id;
  const chip = !revealed || !mine ? 'bid ···'
    : mine.bid === null ? 'PASS'
    : 'bid ' + mine.bid + (won ? ' ✓ wins' : mine.valid ? '' : ' ✗ invalid');
  const chipClass = won ? 'won' : (mine && mine.bid !== null && !mine.valid ? 'invalid' : '');
  return '<section class="panel bot-card" style="--c:' + bot.colour + '">'
    + '<div class="seat">SEAT ' + (mine ? mine.seat : '–') + ' · ' + esc(bot.id) + '</div>'
    + '<h2>' + esc(bot.name) + '</h2><p class="tag">' + esc(bot.tagline) + '</p>'
    + '<div class="score-row"><div class="score">' + legScore + ' <small>pts this leg</small></div>'
    + '<div class="bid-chip ' + chipClass + '">' + chip + '</div></div>'
    + '<div class="bar-label"><span>Capacity left</span><span>' + capLeft + ' / ' + START_CAPACITY
    + ' units</span></div><div class="bar"><i style="width:'
    + (capLeft / START_CAPACITY * 100) + '%"></i></div></section>';
}

function orderTrack(log, step) {
  const entries = flatEntries(log).slice(0, 30);
  const leg = step > 30 ? 2 : 1;
  const legEntries = flatEntries(log).filter((e) => e.leg === leg);
  const cells = legEntries.map((e, i) => {
    const globalIndex = (leg - 1) * 30 + i;
    const colour = globalIndex >= step || !e.winnerId ? ''
      : ' style="background:' + botById(e.winnerId).colour + ';border-color:transparent"';
    return '<i class="' + (globalIndex === step - 1 ? 'now' : '') + '"' + colour
      + ' title="Order ' + (i + 1) + '"></i>';
  }).join('');
  void entries;
  return '<div class="track">' + cells + '</div><div class="track-labels"><span>Leg '
    + leg + ' of 2 — ' + (leg === 1 ? 'as seated' : 'seats swapped, capacity reset to 24')
    + '</span><span><span class="dot" style="background:' + botById(log.botA).colour
    + '"></span>' + esc(botById(log.botA).name) + ' &nbsp; <span class="dot" style="background:'
    + botById(log.botB).colour + '"></span>' + esc(botById(log.botB).name) + '</span></div>';
}

function transport(step, total, label) {
  return '<div class="transport">'
    + '<button class="btn" data-act="start">⏮ Start</button>'
    + '<button class="btn" data-act="back">◀ Step back</button>'
    + '<button class="btn primary" data-act="play">' + (state.playing ? '⏸ Pause' : '▶ Play') + '</button>'
    + '<button class="btn" data-act="fwd">Step forward ▶</button>'
    + '<button class="btn" data-act="end">End ⏭</button>'
    + '<span class="where">' + label + ' · order ' + step + ' / ' + total + '</span></div>';
}

function duelView(log, step, bigBanner) {
  const entries = flatEntries(log);
  const entry = step > 0 ? entries[step - 1] : null;
  const botA = botById(log.botA);
  const botB = botById(log.botB);
  const order = entry ? entry.order : log.orders[0];
  const winner = entry && entry.winnerId ? botById(entry.winnerId).name : null;
  const totalA = entries.slice(0, step).reduce(
    (s, e) => s + (e.winnerId === log.botA ? e.profit : 0), 0);
  const totalB = entries.slice(0, step).reduce(
    (s, e) => s + (e.winnerId === log.botB ? e.profit : 0), 0);
  return seedHashBanner(log, bigBanner)
    + '<div class="versus">' + botCard(botA, entry, log, step > 0)
    + '<section class="panel order-card"><div class="k">'
    + (entry ? 'LEG ' + entry.leg + ' · ORDER ' + (entry.orderIndex + 1) + ' OF 30' : 'READY')
    + '</div><div class="units">' + '▦'.repeat(order.size) + '</div>'
    + '<div class="num">' + order.size + ' units</div>'
    + '<div class="meta">ceiling <b>' + order.ceiling + ' pts</b> · cost <b>' + order.cost
    + ' pts</b> (3/unit)<br>running total <b>' + totalA + ' — ' + totalB + '</b></div>'
    + '<div class="verdict">' + (step === 0 ? 'Press play or step forward'
      : winner ? '🏆 ' + esc(winner) + ' takes it (+' + entry.profit + ')'
      : 'No valid bid — unfilled') + '</div></section>'
    + botCard(botB, entry, log, step > 0) + '</div>'
    + orderTrack(log, step);
}

export function renderArenaScreen() {
  const log = runDuel(state.seed, botById(state.botA), botById(state.botB));
  state.currentLog = log;
  const winnerText = state.step >= 60
    ? (log.winnerId ? 'Duel over: ' + botById(log.winnerId).name + ' wins '
      + log.totals[log.botA] + ' — ' + log.totals[log.botB]
      : 'Duel over: draw ' + log.totals[log.botA] + ' — ' + log.totals[log.botB])
    : 'Both legs count: 30 orders, then the same 30 with seats swapped.';
  $screen.innerHTML =
    '<div class="controls">'
    + '<div class="field"><label>BOT A</label><select id="botA">' + botOptions(state.botA) + '</select></div>'
    + '<div class="field"><label>BOT B</label><select id="botB">' + botOptions(state.botB) + '</select></div>'
    + '<div class="field"><label>SEED</label><input type="text" id="seed" value="' + esc(state.seed) + '" size="12"></div>'
    + '<button class="btn primary" data-act="new-duel">New duel</button>'
    + '<button class="btn" data-act="random-seed">Random seed</button>'
    + '<span class="sub" style="margin:0">' + esc(winnerText) + '</span></div>'
    + duelView(log, state.step, true)
    + transport(state.step, 60, 'Live duel');
  bindDuelControls('arena');
}

function cumulativeChart(log, step) {
  const entries = flatEntries(log);
  let a = 0; let b = 0;
  const ptsA = ['0,86']; const ptsB = ['0,86'];
  entries.forEach((e, i) => {
    if (e.winnerId === log.botA) a += e.profit;
    if (e.winnerId === log.botB) b += e.profit;
    const x = ((i + 1) / 60 * 560).toFixed(1);
    ptsA.push(x + ',' + (86 - a * 1.1).toFixed(1));
    ptsB.push(x + ',' + (86 - b * 1.1).toFixed(1));
  });
  const nowX = (step / 60 * 560).toFixed(1);
  return '<svg viewBox="0 0 560 96" width="100%" height="96" role="img" aria-label="Running score chart">'
    + '<line x1="0" y1="86" x2="560" y2="86" stroke="#26355a"/>'
    + '<line x1="280" y1="4" x2="280" y2="86" stroke="#26355a" stroke-dasharray="4 4"/>'
    + '<polyline points="' + ptsA.join(' ') + '" fill="none" stroke="' + botById(log.botA).colour + '" stroke-width="3"/>'
    + '<polyline points="' + ptsB.join(' ') + '" fill="none" stroke="' + botById(log.botB).colour + '" stroke-width="3"/>'
    + '<line x1="' + nowX + '" y1="0" x2="' + nowX + '" y2="92" stroke="#ffffff" stroke-width="2"/></svg>'
    + '<div class="track-labels"><span>Leg 1</span><span>seats swap</span><span>Leg 2 · final '
    + log.totals[log.botA] + ' — ' + log.totals[log.botB] + '</span></div>';
}

export function renderReplayScreen() {
  const log = state.importedLog
    || runDuel(state.replaySeed, botById(state.replayA), botById(state.replayB));
  state.currentLog = log;
  const entries = flatEntries(log);
  const step = Math.max(1, Math.min(60, state.step));
  const entry = entries[step - 1];
  const from = Math.max(0, Math.min(step - 4, 54));
  const rows = entries.slice(from, from + 6).map((e, i) => {
    const idx = from + i;
    const a = bidFor(e, log.botA); const b = bidFor(e, log.botB);
    const fmt = (x) => x.bid === null ? 'pass' : x.bid + (x.valid ? '' : ' ✗');
    return '<tr class="' + (idx === step - 1 ? 'now' : '') + '"><td>L' + e.leg + ' #'
      + (e.orderIndex + 1) + '</td><td>' + e.order.size + 'u · ceil ' + e.order.ceiling
      + '</td><td>' + fmt(a) + '</td><td>' + fmt(b) + '</td><td>'
      + (e.winnerId ? esc(botById(e.winnerId).name) + ' +' + e.profit : '—')
      + '</td><td>' + e.capacityAfter[log.botA] + ' / ' + e.capacityAfter[log.botB]
      + '</td></tr>';
  }).join('');
  $screen.innerHTML =
    '<div class="controls">'
    + '<div class="field"><label>REOPEN FROM SEED</label><input type="text" id="replaySeed" value="'
    + esc(log.seed) + '" size="12"></div>'
    + '<div class="field"><label>BOT A</label><select id="replayA">' + botOptions(log.botA) + '</select></div>'
    + '<div class="field"><label>BOT B</label><select id="replayB">' + botOptions(log.botB) + '</select></div>'
    + '<button class="btn primary" data-act="open-replay">Open replay</button>'
    + '<button class="btn" data-act="export-log">Export log JSON</button>'
    + '<span class="sub" style="margin:0">Stepped to leg ' + entry.leg + ', order '
    + (entry.orderIndex + 1) + ' of 30.</span></div><div class="compact">'
    + duelView(log, step, true)
    + transport(step, 60, 'Replay')
    + '<div class="grid2"><section class="panel"><h3 class="title">Why this order '
    + (entry.winnerId ? 'was won' : 'went unfilled') + '</h3><div class="why">'
    + esc(entry.why) + '</div><div style="margin-top:12px">' + cumulativeChart(log, step)
    + '</div></section>'
    + '<section class="panel"><h3 class="title">Order log</h3><table><thead><tr>'
    + '<th>ORDER</th><th>SIZE · CEILING</th><th>' + esc(botById(log.botA).name.toUpperCase())
    + ' BID</th><th>' + esc(botById(log.botB).name.toUpperCase())
    + ' BID</th><th>WINNER</th><th>CAP LEFT</th></tr></thead><tbody>' + rows
    + '</tbody></table></section></div></div>';
  bindDuelControls('replay');
}

export function renderLeaderboardScreen() {
  if (!leagueCache) leagueCache = runRoundRobinLeaderboard(builtinBots);
  const maxAvg = Math.max(...leagueCache.rows.map((r) => r.averageScore));
  const rows = leagueCache.rows.map((r, i) => '<tr><td class="rank">' + (i + 1)
    + '</td><td><span class="dot" style="background:' + r.bot.colour + '"></span><b>'
    + esc(r.bot.name) + '</b><div class="sub" style="margin:0">' + esc(r.bot.tagline) + '</div></td>'
    + '<td>' + r.played + '</td><td>' + r.won + '</td><td>' + r.drawn + '</td><td>' + r.lost
    + '</td><td><b>' + r.leaguePoints + '</b></td><td>' + r.averageScore.toFixed(1)
    + '<div class="mini-bar"><i style="width:' + (r.averageScore / maxAvg * 100)
    + '%;background:' + r.bot.colour + '"></i></div></td><td>' + r.ordersWon + '</td></tr>').join('');
  $screen.innerHTML =
    '<div class="controls"><h3 class="title" style="font-size:26px">Round-robin leaderboard</h3>'
    + '<span class="sub" style="margin:0">Every pair, both seat orders · 30 duels · '
    + '3 league points a win, 1 a draw · seeds fixed as league-2026:&lt;pair&gt;</span></div>'
    + '<section class="panel"><table><thead><tr><th>#</th><th>BOT</th><th>PLAYED</th>'
    + '<th>W</th><th>D</th><th>L</th><th>LEAGUE PTS</th><th>AVG SCORE / DUEL</th>'
    + '<th>ORDERS WON</th></tr></thead><tbody>' + rows + '</tbody></table></section>'
    + '<section class="panel" style="margin-top:14px"><h3 class="title">Developer page — in short</h3>'
    + '<p class="sub">A bot is one function: visible state in, integer bid or '
    + '<code>\'pass\'</code> out. Full interface, JSON export/import and how to add '
    + 'your own bot live on screen 5 · Developer.</p>'
    + '<pre class="code">bid(state) → integer | \'pass\'   // state: orderSize, ceiling, cost, capacityLeft, ordersLeft, seat, leg, duelSeed</pre></section>';
}

export function renderVersionComparisonScreen() {
  const opponents = ['sprint', 'marge', 'taktik'].map(botById);
  const cmp = compareBotVersions(botById(state.compareX), botById(state.compareY), opponents);
  const totalDiff = cmp.totalY - cmp.totalX;
  const cards = cmp.matches.map((m) => {
    const max = Math.max(m.scoreX, m.scoreY, 1);
    return '<section class="panel"><h3 class="title">vs ' + esc(m.opponent.name) + '</h3>'
      + '<p class="sub">seed ' + esc(m.seed) + ' · same orders for both versions</p>'
      + '<div class="bar-label"><span>' + esc(cmp.botX.name) + '</span><span>' + m.scoreX
      + ' pts</span></div><div class="mini-bar"><i style="width:' + (m.scoreX / max * 100)
      + '%;background:' + cmp.botX.colour + '"></i></div>'
      + '<div class="bar-label"><span>' + esc(cmp.botY.name) + '</span><span>' + m.scoreY
      + ' pts</span></div><div class="mini-bar"><i style="width:' + (m.scoreY / max * 100)
      + '%;background:' + cmp.botY.colour + '"></i></div>'
      + '<p style="margin-top:10px">Difference <span class="'
      + (m.diff >= 0 ? 'diff-pos' : 'diff-neg') + '">' + (m.diff >= 0 ? '+' : '') + m.diff
      + ' pts</span> · ' + m.changedOrders.length + ' orders changed</p></section>';
  }).join('');
  const changed = cmp.changedOrders.slice(0, 14).map((c) => '<tr><td>' + esc(c.opponent)
    + '</td><td>L' + c.leg + ' #' + (c.orderIndex + 1) + '</td><td>' + c.size + 'u · ceil '
    + c.ceiling + '</td><td>' + esc(c.outcomeX) + '</td><td>' + esc(c.outcomeY)
    + '</td></tr>').join('');
  $screen.innerHTML =
    '<div class="controls">'
    + '<div class="field"><label>VERSION X</label><select id="compareX">' + botOptions(state.compareX) + '</select></div>'
    + '<div class="field"><label>VERSION Y</label><select id="compareY">' + botOptions(state.compareY) + '</select></div>'
    + '<span class="sub" style="margin:0">Same 3 opponents, same seeds. Total '
    + cmp.totalX + ' → ' + cmp.totalY + ' pts (<span class="'
    + (totalDiff >= 0 ? 'diff-pos' : 'diff-neg') + '">' + (totalDiff >= 0 ? '+' : '')
    + totalDiff + '</span>) · ' + cmp.changedOrders.length + ' orders changed result.</span></div>'
    + '<div class="grid3">' + cards + '</div>'
    + '<section class="panel" style="margin-top:14px"><h3 class="title">Orders where the result changed</h3>'
    + '<div class="changed"><table><thead><tr><th>OPPONENT</th><th>ORDER</th><th>SIZE · CEILING</th><th>'
    + esc(cmp.botX.name.toUpperCase()) + '</th><th>' + esc(cmp.botY.name.toUpperCase())
    + '</th></tr></thead><tbody>' + changed + '</tbody></table></div></section>';
  document.getElementById('compareX').addEventListener('change', (e) => {
    state.compareX = e.target.value; render();
  });
  document.getElementById('compareY').addEventListener('change', (e) => {
    state.compareY = e.target.value; render();
  });
}

export function renderDeveloperScreen() {
  const log = state.currentLog
    || runDuel(state.seed, botById(state.botA), botById(state.botB));
  state.currentLog = log;
  $screen.innerHTML =
    '<div class="controls"><h3 class="title" style="font-size:26px">Developer page</h3>'
    + '<span class="sub" style="margin:0">Write a bot, export a duel, import it back — '
    + 'the replay rebuilds it order by order.</span></div>'
    + '<div class="grid2"><section class="panel"><h3 class="title">Bot interface</h3>'
    + '<p class="sub">A bot sees only the order size, ceiling, its cost and its own '
    + 'capacity left — never the rival bid. Return an integer above cost and at or '
    + 'under the ceiling, or <code>\'pass\'</code>. To add a bot, push an object like '
    + 'this into <code>builtinBots</code> in <code>game/src/bots.js</code>.</p>'
    + '<pre class="code">' + esc(botInterfaceExample) + '</pre></section>'
    + '<section class="panel"><h3 class="title">Duel log JSON — export / import</h3>'
    + '<p class="sub">Current duel: seed <b>' + esc(log.seed) + '</b> · hash <b>#'
    + log.hash.slice(0, 12) + '</b> · ' + esc(botById(log.botA).name) + ' '
    + log.totals[log.botA] + ' — ' + log.totals[log.botB] + ' '
    + esc(botById(log.botB).name) + '</p>'
    + '<textarea id="logJson" spellcheck="false">' + esc(exportDuelLogJson(log)) + '</textarea>'
    + '<div class="transport"><button class="btn primary" data-act="export-log">Download JSON</button>'
    + '<button class="btn" data-act="import-log">Import from box → Replay</button></div>'
    + '<p class="sub" id="devMessage">' + esc(state.message) + '</p></section></div>';
  $screen.querySelector('[data-act="export-log"]').addEventListener('click',
    () => downloadDuelLogJson(state.currentLog));
  $screen.querySelector('[data-act="import-log"]').addEventListener('click', () => {
    try {
      state.importedLog = importDuelLogJson(document.getElementById('logJson').value);
      state.step = 1; state.screen = 'replay'; state.message = '';
    } catch (err) {
      state.message = 'Import failed: ' + err.message;
    }
    render();
  });
}

function stopPlaying() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function bindDuelControls(kind) {
  $screen.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'start') { stopPlaying(); state.step = kind === 'replay' ? 1 : 0; }
      if (act === 'back') { stopPlaying(); state.step = Math.max(kind === 'replay' ? 1 : 0, state.step - 1); }
      if (act === 'fwd') { stopPlaying(); state.step = Math.min(60, state.step + 1); }
      if (act === 'end') { stopPlaying(); state.step = 60; }
      if (act === 'play') {
        if (state.playing) stopPlaying();
        else {
          if (state.step >= 60) state.step = kind === 'replay' ? 1 : 0;
          state.playing = true;
          state.timer = setInterval(() => {
            state.step += 1;
            if (state.step >= 60) { state.step = 60; stopPlaying(); }
            render();
          }, 650);
        }
      }
      if (act === 'new-duel') {
        state.botA = document.getElementById('botA').value;
        state.botB = document.getElementById('botB').value;
        state.seed = document.getElementById('seed').value.trim() || '20261222';
        state.step = 0; stopPlaying();
      }
      if (act === 'random-seed') {
        state.seed = String(Math.floor(Math.random() * 90000000) + 10000000);
        state.step = 0; stopPlaying();
      }
      if (act === 'open-replay') {
        state.replaySeed = document.getElementById('replaySeed').value.trim() || '20261222';
        state.replayA = document.getElementById('replayA').value;
        state.replayB = document.getElementById('replayB').value;
        state.importedLog = null; state.step = 1; stopPlaying();
      }
      if (act === 'export-log') downloadDuelLogJson(state.currentLog);
      render();
    });
  });
}

function render() {
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('is-on', t.dataset.screen === state.screen);
  });
  if (state.screen === 'arena') renderArenaScreen();
  else if (state.screen === 'replay') renderReplayScreen();
  else if (state.screen === 'league') renderLeaderboardScreen();
  else if (state.screen === 'compare') renderVersionComparisonScreen();
  else renderDeveloperScreen();
}

document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => { stopPlaying(); state.screen = t.dataset.screen; render(); });
});
render();
