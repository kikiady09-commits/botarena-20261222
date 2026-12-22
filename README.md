# botarena-20261222

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/kikiady09-commits/botarena-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/kikiady09-commits/botarena-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots, built for the
[make.fun](https://make.fun) bounty "Build BotArena: a replayable duel arena
for autonomous bots". Two bot strategies bid blind on delivery orders; you
watch the duel order by order, replay a loss from its seed, read the
round-robin leaderboard, and compare two versions of your bot on identical
tasks.

![BotArena live duel](screenshots/1-arena.jpg)

## The duel

- Exactly 30 delivery orders per leg; each needs 1–5 capacity units and
  pays at most 8–28 points (its price ceiling).
- Each bot starts each leg with 24 capacity units. Cost is 3 points/unit.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid or pass.
- A bid is valid only above cost, at or under the ceiling, and within
  remaining capacity. The lowest valid bid wins; equal bids go to Seat 1
  (fixed priority, shown in the app). An order with no valid bid is
  unfilled.
- The winner spends the capacity and earns its bid minus its cost.
- The same 30 orders are played twice with the seats swapped and capacity
  reset. The higher total score wins the duel; equal totals are a draw.
- Same seed + same two bots always produce exactly the same duel log; the
  seed and a short hash of the log are shown on the arena and replay
  screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause,
   step forward and back with both bids, the winner, capacity left and
   running score visible.
2. **Replay** — reopen any finished duel from its seed (or an imported
   log), step through every order, and read why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both
   seat orders, with wins/draws/losses, league points (3 per win, 1 per
   draw) and average score.
4. **Version comparison** — bot version X vs Y against the same three
   opponents on the same seeds, with the score difference and every order
   whose result changed.
5. **Developer** — the bot interface below, plus JSON export and import of
   a full duel log.

Built-in bots (all deterministic): **Sprint** (bids low to win volume),
**Marge** (bids for margin), **Taktik** (adapts to remaining capacity and
orders left), **Zufall-fix** (seeded pseudo-random), and **Kalkül v1 / v2**
(the version-comparison pair).

## Open the app

Static files, no build step, no network request. Serve `game/` with any
static HTTP server and open it in desktop Chrome:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
# or: node serve.ts
```

## Bot interface

A bot is a JavaScript object whose `bid(state)` receives only what a bot
may see and returns an integer bid or `'pass'`:

```js
export const myBot = {
  id: 'my-bot', name: 'My Bot', colour: '#ffb454',
  tagline: 'What this bot tries to do.',
  bid(state) {
    // state: { orderSize, ceiling, cost, capacityLeft,
    //          ordersLeft, seat, leg, duelSeed, ownScore }
    if (state.orderSize > state.capacityLeft) return 'pass';
    const bid = state.cost + 2 * state.orderSize;
    return bid <= state.ceiling ? bid : 'pass';
  },
};
```

To add a bot, push an object like that into `builtinBots` in
`game/src/bots.js` — the arena, leaderboard and version comparison pick it
up immediately. Keep it deterministic: derive any randomness from
`state.duelSeed` (see Zufall-fix), never from `Math.random()`.

## Duel log JSON

The Developer screen exports the full duel log (seed, bots, all 30 orders,
both legs with every bid/winner/capacity/score, totals and the log hash)
as JSON, and imports such a file back into the Replay screen. Import
validates the format and recomputes the hash, so a tampered log is
rejected.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with the
vendored make.fun library.

## Layout

- `game/index.html`, `game/style.css` — page shell and arena styling
- `game/src/duel-engine.js` — the sealed-bid rules, seeded orders, log hash
- `game/src/bots.js` — bot interface and the six built-in bots
- `game/src/league-and-compare.js` — round-robin leaderboard, version comparison
- `game/src/developer-log.js` — JSON export/import of a full duel log
- `game/src/app.js` — the five screens, driven by the engine
- `screenshots/` — real captures of the running app
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

No third-party libraries are used.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
