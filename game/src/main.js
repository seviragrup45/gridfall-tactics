// Gridfall Tactics — entry point. Owns the screen state machine, the animation queue that
// turns engine events into slides/flashes/floating numbers, and all mouse + keyboard input.
// Rules live in engine.js, drawing in render.js; this file only wires them together.

import { VIEW } from './config.js';
import {
  applyHeal, applyMove, applyStrike, applyWait, createBattle, endPhase, executePlan,
  living, planActivation, reachable, starRating, unitAt,
} from './engine.js';
import { draw, pixelToTile, tileCenter } from './render.js';
import { stageShot, targetIdsFor } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Math.max(1, Number.parseInt(params.get('seed') || '1', 10) || 1);

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem('gridfall-progress') || 'null');
    if (raw && Array.isArray(raw.stars)) return { unlocked: raw.unlocked | 0, stars: raw.stars };
  } catch { /* file:// or private mode: progress just does not persist */ }
  return { unlocked: 0, stars: [0, 0, 0] };
}
function saveProgress() {
  try {
    localStorage.setItem('gridfall-progress',
      JSON.stringify({ unlocked: state.unlocked, stars: state.stars }));
  } catch { /* non-fatal */ }
}

const progress = loadProgress();
const state = {
  screen: 'title',
  battle: createBattle(0, seed),
  seed,
  selectedId: null,
  mode: null, // 'move' (choosing a tile) | 'action' (choosing strike/heal/wait)
  undoTile: null,
  hover: null,
  hoverPx: null,
  cursor: null,
  help: false,
  busy: false,
  buttons: [],
  visual: new Map(), // unitId -> {x, y, alpha, flash} pixel overrides while animating
  floaters: [],
  banner: null,
  targetIds: null,
  finishStars: 0,
  unlocked: progress.unlocked,
  stars: progress.stars,
};

function refreshTargets() {
  state.targetIds = state.selectedId ? targetIdsFor(state.battle, state.selectedId) : null;
}
function selectedUnit() {
  return state.battle.units.find((u) => u.id === state.selectedId && u.alive) || null;
}
function announce(message) {
  statusEl.textContent = message;
}

// ---- animation queue -----------------------------------------------------
// Items are {dur, start?, update(k)} or {run} for logic that must happen mid-sequence
// (planning each enemy activation only after the previous one has visibly resolved).
const queue = [];
let active = null;

function enqueue(item) {
  queue.push(item);
  state.busy = true;
}
function enqueueEvents(events) {
  for (const event of events) {
    if (event.kind === 'move') {
      const path = event.path;
      const start = tileCenter(path[0].x, path[0].y);
      state.visual.set(event.unitId, { x: start.x, y: start.y - 6, alpha: 1, flash: 0 });
      enqueue({
        dur: 0.11 * (path.length - 1) + 0.05,
        update(k) {
          const span = (path.length - 1) * k;
          const i = Math.min(path.length - 2, Math.floor(span));
          const frac = Math.min(1, span - i);
          const a = tileCenter(path[i].x, path[i].y);
          const b = tileCenter(path[Math.min(path.length - 1, i + 1)].x, path[Math.min(path.length - 1, i + 1)].y);
          const v = state.visual.get(event.unitId);
          if (v) { v.x = a.x + (b.x - a.x) * frac; v.y = a.y + (b.y - a.y) * frac - 6; }
        },
        done() { state.visual.delete(event.unitId); },
      });
    } else if (event.kind === 'hit' || event.kind === 'heal') {
      const c = tileCenter(event.x, event.y);
      enqueue({
        dur: 0.42,
        start() {
          const v = state.visual.get(event.unitId) || { x: c.x, y: c.y - 6, alpha: 1, flash: 0 };
          v.flash = 0.9;
          state.visual.set(event.unitId, v);
          state.floaters.push({
            x: c.x, y: c.y - 34, t: 0, life: 0.95,
            text: event.kind === 'hit' ? `-${event.amount}` : `+${event.amount}`,
            color: event.kind === 'hit' ? '#fbbf24' : '#4ade80',
          });
        },
        update(k) {
          const v = state.visual.get(event.unitId);
          if (v) v.flash = 0.9 * (1 - k);
        },
        done() {
          const unit = state.battle.units.find((u) => u.id === event.unitId);
          if (unit && unit.alive) state.visual.delete(event.unitId);
        },
      });
    } else if (event.kind === 'fall') {
      const c = tileCenter(event.x, event.y);
      enqueue({
        dur: 0.55,
        start() {
          const v = state.visual.get(event.unitId) || { x: c.x, y: c.y - 6, alpha: 1, flash: 0 };
          state.visual.set(event.unitId, v);
        },
        update(k) {
          const v = state.visual.get(event.unitId);
          if (v) { v.alpha = 1 - k; v.y = c.y - 6 - k * 14; }
        },
        done() { state.visual.delete(event.unitId); },
      });
    } else if (event.kind === 'phase') {
      enqueue({
        dur: 0.85,
        start() {
          state.banner = {
            t: 0, life: 0.85,
            text: event.phase === 'player' ? `ROUND ${event.round}` : 'CRIMSON PHASE',
            sub: event.phase === 'player' ? 'Your sigils are ready.' : 'The crimson sigils move…',
            color: event.phase === 'player' ? '#2dd4bf' : '#fb7185',
          };
        },
        done() { state.banner = null; },
      });
    } else if (event.kind === 'end') {
      enqueue({ dur: 0.5, run: finishBattle });
    }
  }
}

function pumpQueue(dt) {
  if (!active) {
    active = queue.shift() || null;
    if (!active) {
      if (state.busy) { state.busy = false; afterQueueDrains(); }
      return;
    }
    active.t = 0;
    if (active.run) { const run = active.run; active = null; run(); pumpQueue(0); return; }
    if (active.start) active.start();
  }
  active.t += dt;
  const k = Math.min(1, active.t / active.dur);
  if (active.update) active.update(k);
  if (k >= 1) {
    if (active.done) active.done();
    active = null;
    pumpQueue(0);
  }
}

function afterQueueDrains() {
  const b = state.battle;
  if (state.screen !== 'battle' || b.over) return;
  if (b.phase === 'player' && living(b, 'player').every((u) => u.acted)) {
    beginEnemyPhase(); // last sigil acted: hand over without making the player click
  }
}

// ---- battle flow ---------------------------------------------------------

function startStage(index) {
  state.battle = createBattle(index, seed);
  state.screen = 'battle';
  state.selectedId = null;
  state.mode = null;
  state.undoTile = null;
  state.visual.clear();
  state.floaters = [];
  state.banner = null;
  queue.length = 0;
  active = null;
  state.busy = false;
  state.cursor = { x: 1, y: 3 };
  refreshTargets();
  announce(`${state.battle.stage.name}. ${state.battle.stage.objective}`);
  enqueueEvents([{ kind: 'phase', phase: 'player', round: 1 }]);
}

function finishBattle() {
  const b = state.battle;
  state.finishStars = starRating(b);
  state.screen = 'finish';
  state.selectedId = null;
  state.mode = null;
  refreshTargets();
  if (b.winner === 'player') {
    state.stars[b.stageIndex] = Math.max(state.stars[b.stageIndex] || 0, state.finishStars);
    state.unlocked = Math.max(state.unlocked, Math.min(2, b.stageIndex + 1));
    saveProgress();
  }
  announce(b.winner === 'player' ? 'Victory.' : 'Defeat.');
}

function beginEnemyPhase() {
  const b = state.battle;
  state.selectedId = null;
  state.mode = null;
  state.undoTile = null;
  refreshTargets();
  enqueueEvents(endPhase(b)); // -> enemy phase, fort heals, banner
  for (const unit of living(b, 'enemy')) {
    enqueue({
      run() {
        if (b.over || !unit.alive) return;
        enqueueEvents(executePlan(b, unit, planActivation(b, unit)));
      },
    });
  }
  enqueue({
    run() {
      if (!b.over) enqueueEvents(endPhase(b)); // -> next player round
    },
  });
}

function select(unit) {
  state.selectedId = unit.id;
  state.mode = 'move';
  state.undoTile = null;
  state.cursor = { x: unit.x, y: unit.y };
  refreshTargets();
  announce(`${unit.name} selected. Blue tiles are its movement.`);
}

function clearSelection() {
  state.selectedId = null;
  state.mode = null;
  state.undoTile = null;
  refreshTargets();
}

function afterPlayerAction() {
  clearSelection();
  if (state.battle.over) enqueueEvents([{ kind: 'end', winner: state.battle.winner }]);
}

// ---- input ---------------------------------------------------------------

function clickTile(tile) {
  const b = state.battle;
  if (state.screen !== 'battle' || state.busy || b.phase !== 'player' || b.over) return;
  state.cursor = { ...tile };
  const clicked = unitAt(b, tile.x, tile.y);
  const selected = selectedUnit();

  if (selected && clicked && clicked.side === 'enemy' && state.targetIds?.strikes.has(clicked.id)) {
    enqueueEvents(applyStrike(b, selected, clicked));
    afterPlayerAction();
    return;
  }
  if (selected && clicked && clicked.side === 'player' && clicked !== selected
    && state.targetIds?.heals.has(clicked.id)) {
    enqueueEvents(applyHeal(b, selected, clicked));
    afterPlayerAction();
    return;
  }
  if (clicked && clicked.side === 'player' && !clicked.acted) {
    if (selected && clicked.id === selected.id && state.mode === 'move') {
      state.mode = 'action'; // clicked itself: strike/heal/wait from here
      refreshTargets();
    } else {
      select(clicked);
    }
    return;
  }
  if (selected && state.mode === 'move') {
    const dest = reachable(b, selected).get(`${tile.x},${tile.y}`);
    if (dest && (dest.x !== selected.x || dest.y !== selected.y)) {
      state.undoTile = { x: selected.x, y: selected.y };
      enqueueEvents(applyMove(b, selected, dest));
      state.mode = 'action';
      refreshTargets();
      announce(`${selected.name} moved. Strike a red-ringed foe, heal, wait, or undo.`);
      return;
    }
    clearSelection();
  }
}

function pressButton(id) {
  const b = state.battle;
  if (id.startsWith('stage-')) { startStage(Number(id.slice(6))); return; }
  if (id === 'menu') { state.screen = 'title'; state.help = false; return; }
  if (id === 'restart' || id === 'replay') { startStage(b.stageIndex); return; }
  if (id === 'next') { startStage(Math.min(2, b.stageIndex + 1)); return; }
  if (id === 'help') { state.help = true; return; }
  if (id === 'close-help') { state.help = false; return; }
  if (state.screen !== 'battle' || state.busy || b.phase !== 'player' || b.over) return;
  if (id === 'endturn') beginEnemyPhase();
  if (id === 'wait') {
    const selected = selectedUnit();
    if (selected) { enqueueEvents(applyWait(b, selected)); afterPlayerAction(); }
  }
  if (id === 'undo') {
    const selected = selectedUnit();
    if (selected && state.undoTile) {
      selected.x = state.undoTile.x;
      selected.y = state.undoTile.y;
      selected.movedTiles = 0;
      state.undoTile = null;
      state.mode = 'move';
      refreshTargets();
    }
  }
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.width / rect.width),
    y: (event.clientY - rect.top) * (VIEW.height / rect.height),
  };
}

canvas.addEventListener('pointermove', (event) => {
  const p = canvasPoint(event);
  state.hoverPx = p;
  state.hover = pixelToTile(p.x, p.y);
});
canvas.addEventListener('pointerleave', () => {
  state.hover = null;
  state.hoverPx = null;
});
canvas.addEventListener('pointerdown', (event) => {
  const p = canvasPoint(event);
  state.hoverPx = p;
  const hit = [...state.buttons].reverse()
    .find((btn) => btn.enabled && p.x >= btn.x && p.x <= btn.x + btn.w && p.y >= btn.y && p.y <= btn.y + btn.h);
  if (hit) { pressButton(hit.id); return; }
  if (state.help) return;
  const tile = pixelToTile(p.x, p.y);
  if (tile) clickTile(tile);
});

window.addEventListener('keydown', (event) => {
  const keyName = event.key.toLowerCase();
  if (keyName === 'h') { state.help = !state.help; return; }
  if (state.help) { if (keyName === 'escape') state.help = false; return; }
  if (state.screen === 'title') {
    if (['1', '2', '3'].includes(keyName)) {
      const index = Number(keyName) - 1;
      if (index <= state.unlocked) startStage(index);
    }
    return;
  }
  if (keyName === 'm') { state.screen = 'title'; return; }
  if (keyName === 'r') { startStage(state.battle.stageIndex); return; }
  if (state.screen !== 'battle' || state.busy) return;
  const b = state.battle;
  if (keyName === 'tab') {
    event.preventDefault();
    const ready = living(b, 'player').filter((u) => !u.acted);
    if (!ready.length) return;
    const at = ready.findIndex((u) => u.id === state.selectedId);
    select(ready[(at + 1) % ready.length]);
  } else if (keyName.startsWith('arrow')) {
    event.preventDefault();
    const cursor = state.cursor || { x: 0, y: 0 };
    if (keyName === 'arrowleft') cursor.x = Math.max(0, cursor.x - 1);
    if (keyName === 'arrowright') cursor.x = Math.min(10, cursor.x + 1);
    if (keyName === 'arrowup') cursor.y = Math.max(0, cursor.y - 1);
    if (keyName === 'arrowdown') cursor.y = Math.min(7, cursor.y + 1);
    state.cursor = cursor;
    state.hover = { ...cursor };
  } else if (keyName === 'enter') {
    if (state.cursor) clickTile(state.cursor);
  } else if (keyName === ' ' || keyName === 'e') {
    event.preventDefault();
    if (b.phase === 'player' && !b.over) beginEnemyPhase();
  } else if (keyName === 'w') {
    pressButton('wait');
  } else if (keyName === 'escape') {
    if (state.mode === 'action' && state.undoTile) pressButton('undo');
    else clearSelection();
  }
});

// ---- sizing + main loop --------------------------------------------------

function resize() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
  canvas.width = Math.floor(VIEW.width * scale * dpr);
  canvas.height = Math.floor(VIEW.height * scale * dpr);
  ctx.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Screenshot staging: ?shot=title|play|attack|finish&seed=N adopts a scene played forward
// through the real rules (see shots.js). Normal play never takes this branch.
const shot = params.get('shot');
if (shot) {
  Object.assign(state, stageShot(shot, seed));
  refreshTargets();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  pumpQueue(dt);
  if (state.banner) state.banner.t += dt;
  for (const floater of state.floaters) floater.t += dt;
  state.floaters = state.floaters.filter((f) => f.t < f.life);
  draw(ctx, state, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
