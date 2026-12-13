[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/seviragrup45/gridfall-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/seviragrup45/gridfall-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

# Gridfall Tactics

A turn-based tactics game of geometric sigils on shattered sky-isles. Command five to seven
teal sigils across an 11×8 grid, out-position the crimson host, and clear three hand-built
stages. Every combat forecast is exact — damage and counterattack are shown before you commit,
so victory is pure positioning. No luck, no sound, no images: every token and tile is drawn
with canvas shapes.

Built for the make.fun bounty
[Make the best turn-based tactics game](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).
Plain canvas + ES modules: no build step, no network, runs offline from static files.

## How to play

- **Select:** click a teal sigil (or `Tab` to cycle). Blue tiles are where it can move;
  the dotted line previews the path. Click a blue tile to move — **Undo** takes it back.
- **Attack:** red-ringed enemies can be struck. Hover one for the exact **combat forecast**
  (damage dealt, counterattack taken, both HP swings), then click to strike. The red overlay
  shows the selected sigil's full strike range.
- **Heal:** the Mender clicks a green-ringed ally to restore 10 HP.
- **Terrain:** Forest +2 DEF (cover, costs 2 to enter) · Hill +2 ATK, +1 DEF, +1 range ·
  Fort +3 DEF, +1 ATK, heals 2 HP each round · Water and Wall are impassable.
- **Turns:** each sigil acts once per round. The turn-order panel tracks ready/done for both
  sides; when your last sigil acts, the crimson phase begins automatically. **End Turn**
  (`Space`/`E`) hands over early.
- **Keys:** `Tab` next unit · Arrows move cursor · `Enter` confirm · `W` wait ·
  `Esc` cancel/undo · `H` help · `R` restart · `M` menu · `1`–`3` pick a stage.
- **Stages:** Verdant Crossing → Shattered Causeway → Crown of Isles. Winning unlocks the
  next stage and earns 1–3 stars (speed against par, sigils lost). Progress persists locally.
- **Seeds:** add `?seed=N` to the address for a shareable battle — the enemy AI breaks ties
  with the seed, so the same seed always plays the same crimson phase.

## The sigils

| Sigil | HP | ATK | DEF | Move | Range | Role |
| --- | --- | --- | --- | --- | --- | --- |
| Vanguard | 27 | 9 | 4 | 4 | 1 | Armoured front line; holds forts and chokes |
| Lancer | 20 | 8 | 2 | 6 | 1 | Fast striker; +3 damage after moving 3+ tiles |
| Prism Archer | 17 | 8 | 1 | 4 | 2–3 | Ranged fire (range 4 from a hill), weak up close |
| Mender | 18 | 5 | 2 | 5 | 1–2 | Restores 10 HP to an ally, or pokes for 5 |

The crimson host fields the same archetypes as Brutes, Stingers, Hexbows, and Wardens.
Its AI evaluates every reachable tile with the same exact forecasts the player sees —
it focuses wounded sigils, hunts your Mender, takes cover, and retreats its Warden to heal.

## Strategy notes

- Forests and forts are worth a detour: +2/+3 DEF blunts every forecast against you,
  and an uncontested fort restores 2 HP at the start of your phase.
- Hills extend a Prism Archer to range 4 — park one there and the crimson host must
  cross open ground to reach it, while your Vanguards hold the crossing tiles.
- A Lancer that moves 3+ tiles before striking hits for +3; keep it behind the line
  until a wounded Hexbow or Warden steps inside its long reach.
- The Mender is the AI's favourite target. Screen it with a Vanguard, heal from
  range 2, and never end its turn on plain ground next to a Stinger.

## Run locally

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve the `game/` folder with any static file server. To package the make.fun entry
exactly as the grader sees it:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are staged through the real rules with `?shot=title|play|attack|finish&seed=1`
(see `shots.json` and `game/src/shots.js`).

## Layout

- `game/src/config.js` — layout, terrain table, unit types, the three stage maps
- `game/src/random.js` — seeded RNG (a battle is its stage + seed)
- `game/src/engine.js` — pure rules: Dijkstra movement, exact forecasts, counterattacks,
  fort healing, the planning AI, star rating (runs headless in Node for tests)
- `game/src/render.js` — every screen drawn with canvas shapes; records clickable buttons
- `game/src/main.js` — screen state machine, animation queue, mouse + keyboard input
- `game/src/shots.js` — `?shot=` screenshot staging played forward through the real rules
- `main.ts` — copies `game/` + `screenshots/` out and writes `dossier.json`
- `serve.ts` — tiny static server for local play
- `vendor/makefun-game.ts` — the vendored make.fun dossier library, unmodified

## License

MIT — see `LICENSE`.
