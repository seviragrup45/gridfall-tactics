// Gridfall Tactics — the rules engine. Pure logic, no DOM, no timers: the browser game, the
// screenshot staging, and the Node test harness all drive battles through these functions.
// A battle state is a plain object; every action returns a list of events (move / hit / heal /
// fall / phase) that the renderer animates and the tests assert on.

import { BOARD, STAGES, TERRAIN, UNIT_TYPES } from './config.js';
import { makeRng } from './random.js';

export const key = (x, y) => `${x},${y}`;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

let nextId = 1;

function makeUnit(type, side, x, y) {
  const t = UNIT_TYPES[type];
  return {
    id: nextId++, type, side, x, y,
    name: side === 'player' ? t.playerName : t.enemyName,
    hp: t.hp, maxHp: t.hp, atk: t.atk, def: t.def, move: t.move,
    minRange: t.minRange, maxRange: t.maxRange, healPower: t.heal, charge: t.charge,
    acted: false, movedTiles: 0, alive: true,
  };
}

/** Fresh battle on stage `stageIndex` (0-based) with the given seed. Player phase, round 1. */
export function createBattle(stageIndex, seed = 1) {
  const stage = STAGES[stageIndex];
  const units = [];
  for (const [type, x, y] of stage.player) units.push(makeUnit(type, 'player', x, y));
  for (const [type, x, y] of stage.enemy) units.push(makeUnit(type, 'enemy', x, y));
  return {
    stageIndex, stage, seed, rng: makeRng(seed),
    units, round: 1, phase: 'player', over: false, winner: null,
    stats: { playerLost: 0, enemyLost: 0, damageDealt: 0, healingDone: 0 },
    log: [`${stage.name} — ${stage.objective}`],
  };
}

export const terrainAt = (battle, x, y) => TERRAIN[battle.stage.map[y][x]];
export const unitAt = (battle, x, y) => battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const living = (battle, side) => battle.units.filter((u) => u.alive && u.side === side);
export const otherSide = (side) => (side === 'player' ? 'enemy' : 'player');

/**
 * Dijkstra flood from a unit's tile: every tile it can end its move on, with the movement
 * cost and the path. Terrain costs apply; water/walls block; enemies block passage entirely;
 * allies can be passed through but not stopped on. The unit's own tile is included (cost 0)
 * so "attack without moving" and "wait" share the same code path.
 */
export function reachable(battle, unit) {
  const dist = new Map([[key(unit.x, unit.y), 0]]);
  const prev = new Map();
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > dist.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const step = terrainAt(battle, nx, ny).move;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      if (cost < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), cost);
        prev.set(key(nx, ny), key(cur.x, cur.y));
        queue.push({ x: nx, y: ny, cost });
      }
    }
  }
  const tiles = new Map();
  for (const [k, cost] of dist) {
    const [x, y] = k.split(',').map(Number);
    const occupant = unitAt(battle, x, y);
    if (occupant && occupant !== unit) continue; // pass through allies, never stop on anyone
    const path = [];
    let cursor = k;
    while (cursor) {
      const [px, py] = cursor.split(',').map(Number);
      path.unshift({ x: px, y: py });
      cursor = prev.get(cursor);
    }
    tiles.set(k, { x, y, cost, path });
  }
  return tiles;
}

/** Effective strike band from a tile: hills extend a ranged unit's maximum range by 1
 *  (melee sigils gain the attack/defense bonus, not reach). */
export function rangeBand(battle, unit, fromX = unit.x, fromY = unit.y) {
  const bonus = unit.maxRange > 1 ? terrainAt(battle, fromX, fromY).range : 0;
  return { min: unit.minRange, max: unit.maxRange + bonus };
}

export function canStrike(battle, unit, target, fromX = unit.x, fromY = unit.y) {
  if (!target.alive || target.side === unit.side) return false;
  const d = Math.abs(fromX - target.x) + Math.abs(fromY - target.y);
  const band = rangeBand(battle, unit, fromX, fromY);
  return d >= band.min && d <= band.max;
}

export function canHeal(battle, unit, target, fromX = unit.x, fromY = unit.y) {
  if (unit.healPower <= 0 || !target.alive || target.side !== unit.side || target === unit) return false;
  if (target.hp >= target.maxHp) return false;
  const d = Math.abs(fromX - target.x) + Math.abs(fromY - target.y);
  return d >= 1 && d <= 2;
}

/** Enemies this unit could strike standing on (fromX, fromY); allies it could heal there. */
export function targetsFrom(battle, unit, fromX = unit.x, fromY = unit.y) {
  return {
    strikes: battle.units.filter((u) => canStrike(battle, unit, u, fromX, fromY)),
    heals: battle.units.filter((u) => canHeal(battle, unit, u, fromX, fromY)),
  };
}

/** Every tile in the unit's strike band from (fromX, fromY) — the red range overlay. */
export function rangeTiles(battle, unit, fromX = unit.x, fromY = unit.y) {
  const band = rangeBand(battle, unit, fromX, fromY);
  const tiles = [];
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) {
      const d = Math.abs(fromX - x) + Math.abs(fromY - y);
      if (d >= band.min && d <= band.max) tiles.push({ x, y });
    }
  }
  return tiles;
}

/**
 * Exact damage of one strike. ATK + terrain attack bonus + charge bonus, minus DEF and the
 * defender's terrain cover, floored at 1. `movedTiles` is how far the attacker travelled
 * this activation (the Lancer/Stinger charge). No randomness anywhere: forecasts are exact.
 */
export function strikeDamage(battle, attacker, defender, movedTiles = attacker.movedTiles, fromX = attacker.x, fromY = attacker.y) {
  const chargeBonus = attacker.charge > 0 && movedTiles >= 3 ? attacker.charge : 0;
  const raw = attacker.atk + terrainAt(battle, fromX, fromY).atk + chargeBonus
    - defender.def - terrainAt(battle, defender.x, defender.y).def;
  return Math.max(1, raw);
}

/**
 * Full forecast for attacker striking defender (attacker hypothetically on fromX/fromY after
 * travelling movedTiles): damage dealt, whether it fells the defender, and the counterattack
 * (60% of the defender's own strike, if it survives and the attacker is inside its band).
 */
export function forecast(battle, attacker, defender, movedTiles = attacker.movedTiles, fromX = attacker.x, fromY = attacker.y) {
  const damage = strikeDamage(battle, attacker, defender, movedTiles, fromX, fromY);
  const defenderAfter = Math.max(0, defender.hp - damage);
  let counter = 0;
  if (defenderAfter > 0) {
    const band = rangeBand(battle, defender);
    const d = Math.abs(fromX - defender.x) + Math.abs(fromY - defender.y);
    if (d >= band.min && d <= band.max) {
      counter = Math.max(1, Math.floor(strikeDamage(battle, defender, attacker, 0) * 0.6));
    }
  }
  return {
    damage, defenderAfter, counter,
    attackerAfter: Math.max(0, attacker.hp - counter),
    fells: defenderAfter === 0, counterFells: counter >= attacker.hp,
  };
}

function applyDamage(battle, unit, amount, events, source) {
  unit.hp = Math.max(0, unit.hp - amount);
  events.push({ kind: 'hit', unitId: unit.id, amount, x: unit.x, y: unit.y, source });
  if (unit.hp === 0 && unit.alive) {
    unit.alive = false;
    if (unit.side === 'player') battle.stats.playerLost++; else battle.stats.enemyLost++;
    events.push({ kind: 'fall', unitId: unit.id, x: unit.x, y: unit.y });
    battle.log.push(`${unit.name} fades from the board.`);
  }
}

function checkEnd(battle, events) {
  if (battle.over) return;
  const players = living(battle, 'player').length;
  const enemies = living(battle, 'enemy').length;
  if (enemies === 0 || players === 0) {
    battle.over = true;
    battle.winner = enemies === 0 ? 'player' : 'enemy';
    events.push({ kind: 'end', winner: battle.winner });
    battle.log.push(battle.winner === 'player' ? 'Victory — the crossing is yours.' : 'Defeat — your sigils have fallen.');
  }
}

/** Move a unit along a reachable path. Does not end its activation. Returns events. */
export function applyMove(battle, unit, tile) {
  const events = [];
  const from = { x: unit.x, y: unit.y };
  unit.x = tile.x; unit.y = tile.y;
  unit.movedTiles = Math.max(0, tile.path.length - 1);
  events.push({ kind: 'move', unitId: unit.id, from, path: tile.path });
  return events;
}

/** Strike a target (with counterattack). Ends the attacker's activation. Returns events. */
export function applyStrike(battle, attacker, defender) {
  const events = [];
  const f = forecast(battle, attacker, defender);
  battle.log.push(`${attacker.name} strikes ${defender.name} for ${f.damage}.`);
  if (attacker.side === 'player') battle.stats.damageDealt += f.damage;
  applyDamage(battle, defender, f.damage, events, attacker.id);
  if (f.counter > 0 && defender.alive) {
    battle.log.push(`${defender.name} counters for ${f.counter}.`);
    applyDamage(battle, attacker, f.counter, events, defender.id);
  }
  attacker.acted = true;
  checkEnd(battle, events);
  return events;
}

/** Heal an ally. Ends the healer's activation. Returns events. */
export function applyHeal(battle, healer, target) {
  const events = [];
  const amount = Math.min(healer.healPower, target.maxHp - target.hp);
  target.hp += amount;
  if (healer.side === 'player') battle.stats.healingDone += amount;
  battle.log.push(`${healer.name} restores ${amount} HP to ${target.name}.`);
  events.push({ kind: 'heal', unitId: target.id, amount, x: target.x, y: target.y, source: healer.id });
  healer.acted = true;
  return events;
}

export function applyWait(battle, unit) {
  unit.acted = true;
  return [{ kind: 'wait', unitId: unit.id }];
}

/**
 * Hand over to the other side: reset its activations, apply fort healing, advance the round
 * when play returns to the player. Returns events (phase banner + fort heals).
 */
export function endPhase(battle) {
  const events = [];
  battle.phase = otherSide(battle.phase);
  if (battle.phase === 'player') battle.round++;
  for (const unit of living(battle, battle.phase)) {
    unit.acted = false;
    unit.movedTiles = 0;
    const heal = terrainAt(battle, unit.x, unit.y).heal;
    // A contested fort does not heal: an adjacent foe keeps the pressure on, which stops
    // two armoured sigils from camping twin forts and cancelling each other out forever.
    const contested = living(battle, otherSide(battle.phase))
      .some((foe) => Math.abs(foe.x - unit.x) + Math.abs(foe.y - unit.y) === 1);
    if (heal > 0 && !contested && unit.hp < unit.maxHp) {
      const amount = Math.min(heal, unit.maxHp - unit.hp);
      unit.hp += amount;
      events.push({ kind: 'heal', unitId: unit.id, amount, x: unit.x, y: unit.y, source: 'fort' });
      battle.log.push(`${unit.name} recovers ${amount} HP in the fort.`);
    }
  }
  events.push({ kind: 'phase', phase: battle.phase, round: battle.round });
  battle.log.push(battle.phase === 'player' ? `Round ${battle.round} — your move.` : 'Crimson phase.');
  return events;
}

/**
 * Score one candidate activation (stand on `tile`, then strike/heal/wait) for the AI and for
 * the test bot. Rewards damage, felling blows, healing, cover, and closing distance;
 * punishes counterattack damage and standing exposed next to many foes. Exact forecasts make
 * the AI honest: it never "knows" anything the player could not compute from the forecast.
 */
function scoreActivation(battle, unit, tile, action) {
  let score = terrainAt(battle, tile.x, tile.y).def * 2.2 + terrainAt(battle, tile.x, tile.y).atk * 1.2;
  const foes = living(battle, otherSide(unit.side));
  const nearest = Math.min(...foes.map((f) => Math.abs(tile.x - f.x) + Math.abs(tile.y - f.y)), 99);
  if (action.kind === 'strike') {
    const f = forecast(battle, unit, action.target, Math.max(0, tile.path.length - 1), tile.x, tile.y);
    score += 14 + f.damage * 3.4 + (f.fells ? 30 : 0) - f.counter * 2.0 - (f.counterFells ? 34 : 0);
    score += (1 - action.target.hp / action.target.maxHp) * 7; // focus the wounded
    if (action.target.healPower > 0) score += 4; // menders/wardens are priority targets
  } else if (action.kind === 'heal') {
    const missing = action.target.maxHp - action.target.hp;
    // Small top-ups are worth little: without this, two menders can stall a battle forever.
    score += missing >= 7 ? Math.min(unit.healPower, missing) * 2.2 + 4 : missing * 0.8;
    score -= nearest * 0.5;
  } else {
    score -= nearest * 2.6; // no action available: close the distance, always
    if (unit.healPower > 0) score -= nearest * 0.4; // menders hang back a little
  }
  // Exposure: foes that could reach this tile next phase (rough threat radius). Kept small
  // next to the strike bonus so battles resolve instead of both sides hovering out of range.
  for (const foe of foes) {
    const d = Math.abs(tile.x - foe.x) + Math.abs(tile.y - foe.y);
    if (d <= foe.move + foe.maxRange) score -= unit.hp <= 8 ? 2.4 : 0.7;
  }
  return score;
}

/**
 * Plan one unit's whole activation: the best (tile, action) pair over every reachable tile.
 * Ties are broken with the battle RNG so seeds vary the enemy phase. Returns
 * { tile, action: {kind:'strike'|'heal'|'wait', target?}, score }.
 */
export function planActivation(battle, unit) {
  const tiles = [...reachable(battle, unit).values()];
  let best = null;
  for (const tile of tiles) {
    const { strikes, heals } = targetsFrom(battle, unit, tile.x, tile.y);
    const actions = [
      ...strikes.map((target) => ({ kind: 'strike', target })),
      ...heals.map((target) => ({ kind: 'heal', target })),
      { kind: 'wait' },
    ];
    for (const action of actions) {
      const score = scoreActivation(battle, unit, tile, action) + battle.rng() * 0.35;
      if (!best || score > best.score) best = { tile, action, score };
    }
  }
  return best;
}

/** Execute a planned activation through the real rules. Returns events. */
export function executePlan(battle, unit, plan) {
  let events = [];
  if (plan.tile.x !== unit.x || plan.tile.y !== unit.y) events = events.concat(applyMove(battle, unit, plan.tile));
  else unit.movedTiles = 0;
  if (battle.over) return events;
  if (plan.action.kind === 'strike' && plan.action.target.alive) events = events.concat(applyStrike(battle, unit, plan.action.target));
  else if (plan.action.kind === 'heal' && plan.action.target.alive) events = events.concat(applyHeal(battle, unit, plan.action.target));
  else events = events.concat(applyWait(battle, unit));
  return events;
}

/**
 * Play one full phase for `side` with the planner (the enemy AI; also the test bot when side
 * is 'player'). Stops early if the battle ends. Returns every event in order.
 */
export function playPhase(battle, side) {
  let events = [];
  for (const unit of living(battle, side)) {
    if (battle.over) break;
    if (!unit.alive || unit.acted) continue;
    events = events.concat(executePlan(battle, unit, planActivation(battle, unit)));
  }
  return events;
}

/** Star rating for a victory: speed against par, minus sigils lost. */
export function starRating(battle) {
  if (battle.winner !== 'player') return 0;
  let stars = 3;
  if (battle.round > battle.stage.par) stars--;
  if (battle.round > battle.stage.par + 3) stars--;
  if (battle.stats.playerLost >= 2) stars--;
  if (battle.stats.playerLost >= 4) stars--;
  return Math.max(1, stars);
}
