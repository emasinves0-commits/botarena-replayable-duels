# BotArena — replayable sealed-bid duels for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/emasinves0-commits/botarena-replayable-duels/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/emasinves0-commits/botarena-replayable-duels/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies duel over 30 sealed-bid delivery orders (size 1–5,
ceiling 8–28 pts, cost 3/unit, start capacity 24). Lowest valid bid wins,
seat 1 takes equal bids, winner earns bid − cost and spends the capacity.
The same orders are played twice with seats swapped. Every order explains
itself: why it was won, and the dearest bid that would still have won.

## Open the app

Serve `game/` with any static server and open `index.html` in desktop
Chrome. No build step, no network requests, no external fonts or scripts.

```sh
python3 -m http.server --directory game
# open http://127.0.0.1:8000/
```

Screens: **Arena** (choose bots + seed, play/pause/step both legs),
**Replay** (reopen any duel from its seed; seed + duel-log hash shown big),
**Leaderboard** (round-robin of all 6 built-in bots, 3 seeds × 15 pairs =
45 duels, league points 3/1/0), **Compare versions** (Sprint vs Sprint v2
against the same 3 opponents on the same seeds, changed orders listed),
**Developer** (bot interface + JSON export/import with hash verification).

## Bot interface

A bot is one function. It receives only the visible state and returns an
integer bid or `null` to pass. A bid is valid only above cost (3 × size),
at most the ceiling, with enough capacity left.

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', tagline: 'what it does',
  bid(state) {
    // state: { order: { index, size, ceiling }, ordersLeft,
    //          capacityLeft, score, seat, history }
    const cost = 3 * state.order.size;
    if (state.order.size > state.capacityLeft) return null;
    return Math.min(state.order.ceiling, cost + 2);
  },
};
```

## Add a bot

Add the object to `BUILT_IN_BOTS` in `game/bots.js`. It appears in every
picker and in the round-robin automatically. Keep it deterministic: no
`Math.random`, no clock — derive any pseudo-randomness from visible state
(see `zufallFixBot`), or replays stop matching their hash.

Built-ins: Sprint (cost+1 volume), Sprint v2 (cost+2, skips capacity
traps), Marge (85% of ceiling), Taktik (adapts to capacity + orders left),
Ledger (shadow price per capacity unit from revealed history), Zufall-fix
(seeded pseudo-random).

## Determinism

Same seed + same two bots → identical duel log and identical
`fnv1a-xxxxxxxx` hash (`duelLogHash` in `game/engine.js`). Importing a log
replays it through the engine and refuses a hash mismatch.

## Entry program

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `dossier.json` with the vendored
make.fun library in `vendor/makefun-game.ts`, unchanged.
