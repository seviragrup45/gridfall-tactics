// Gridfall Tactics — renderer. Every pixel is drawn with canvas shapes: terrain tiles,
// geometric sigil tokens, highlights, panels. No images, no fonts beyond the system stack,
// no sound. draw() also records the clickable buttons/cards into state for input hit-testing,
// so what you see is exactly what you can click.

import { BOARD, HELP_LINES, PANEL, SIDE, STAGES, TERRAIN, UNIT_TYPES, VIEW } from './config.js';
import { forecast, key, living, rangeTiles, reachable, targetsFrom, terrainAt, unitAt } from './engine.js';
import { tileHash } from './random.js';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const INK = '#e2e8f0';
const MUTED = '#94a3b8';
const PANEL_BG = 'rgba(15,23,42,0.92)';
const PANEL_EDGE = 'rgba(148,163,184,0.35)';

export const tileCenter = (x, y) => ({
  x: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
  y: BOARD.y + y * BOARD.tile + BOARD.tile / 2,
});
export const pixelToTile = (px, py) => {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows ? { x, y } : null;
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(ctx, x, y, w, h, fill = PANEL_BG) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function button(ctx, state, id, x, y, w, h, label, opts = {}) {
  const enabled = opts.enabled !== false;
  const hot = enabled && state.hoverPx && state.hoverPx.x >= x && state.hoverPx.x <= x + w
    && state.hoverPx.y >= y && state.hoverPx.y <= y + h;
  rr(ctx, x, y, w, h, 9);
  ctx.fillStyle = !enabled ? 'rgba(51,65,85,0.55)'
    : opts.primary ? (hot ? '#0d9488' : '#0f766e')
    : hot ? 'rgba(71,85,105,0.95)' : 'rgba(30,41,59,0.95)';
  ctx.fill();
  ctx.strokeStyle = opts.primary ? '#2dd4bf' : PANEL_EDGE;
  ctx.lineWidth = opts.primary ? 2 : 1;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 16, enabled ? '#f8fafc' : '#64748b', 'center', 700);
  state.buttons.push({ id, x, y, w, h, enabled });
}

// ---- terrain -------------------------------------------------------------

const TILE_FILL = {
  '.': ['#3d6b4c', '#406f4f'],
  F: ['#2c5238', '#2f573c'],
  H: ['#8a7a52', '#918055'],
  '~': ['#1d4e6b', '#20536f'],
  '#': ['#4b4458', '#504a5e'],
  '+': ['#6b5a33', '#71603a'],
};

function drawTerrainTile(ctx, battle, x, y) {
  const ch = battle.stage.map[y][x];
  const px = BOARD.x + x * BOARD.tile;
  const py = BOARD.y + y * BOARD.tile;
  const t = BOARD.tile;
  ctx.fillStyle = TILE_FILL[ch][(x + y) % 2];
  ctx.fillRect(px, py, t, t);
  // deterministic speckles so plain ground has texture without flicker
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 3; i++) {
    const sx = px + 6 + tileHash(x, y, i) * (t - 12);
    const sy = py + 6 + tileHash(y, x, i + 7) * (t - 12);
    ctx.fillRect(sx, sy, 3, 3);
  }
  const cx = px + t / 2, cy = py + t / 2;
  if (ch === 'F') {
    // stylised pine triangles
    for (const [ox, oy, s] of [[-16, 8, 15], [14, 10, 13], [0, -12, 17]]) {
      ctx.fillStyle = '#1c3a28';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - s);
      ctx.lineTo(cx + ox - s * 0.72, cy + oy + s * 0.8);
      ctx.lineTo(cx + ox + s * 0.72, cy + oy + s * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(74,222,128,0.5)';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - s);
      ctx.lineTo(cx + ox - s * 0.34, cy + oy - s * 0.1);
      ctx.lineTo(cx + ox + s * 0.34, cy + oy - s * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (ch === 'H') {
    ctx.strokeStyle = 'rgba(254,243,199,0.75)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const [oy, w] of [[-12, 15], [2, 20], [16, 25]]) {
      ctx.beginPath();
      ctx.moveTo(cx - w, cy + oy + 8);
      ctx.lineTo(cx, cy + oy - 6);
      ctx.lineTo(cx + w, cy + oy + 8);
      ctx.stroke();
    }
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(125,211,252,0.65)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const oy of [-16, 0, 16]) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const wx = px + 8 + i * ((t - 16) / 4);
        const wy = cy + oy + (i % 2 === 0 ? -3 : 3);
        if (i === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
      }
      ctx.stroke();
    }
  } else if (ch === '#') {
    ctx.fillStyle = 'rgba(15,10,25,0.45)';
    ctx.fillRect(px + 5, py + 5, t - 10, t - 10);
    ctx.strokeStyle = 'rgba(203,213,225,0.4)';
    ctx.lineWidth = 2;
    for (const oy of [-14, 0, 14]) {
      ctx.beginPath();
      ctx.moveTo(px + 7, cy + oy);
      ctx.lineTo(px + t - 7, cy + oy);
      ctx.stroke();
    }
    for (const [ox, oy] of [[-12, -7], [10, -7], [0, 7], [-18, 21], [16, 21]]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 7);
      ctx.lineTo(cx + ox, cy + oy + 7);
      ctx.stroke();
    }
  } else if (ch === '+') {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, py + 8);
    ctx.lineTo(px + t - 8, cy);
    ctx.lineTo(cx, py + t - 8);
    ctx.lineTo(px + 8, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = 'rgba(251,191,36,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(2,6,23,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);
}

// ---- unit tokens ---------------------------------------------------------

function tokenPath(ctx, shape, cx, cy, r) {
  ctx.beginPath();
  if (shape === 'shield') {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.85, cy - r * 0.55);
    ctx.lineTo(cx + r * 0.85, cy + r * 0.25);
    ctx.quadraticCurveTo(cx + r * 0.85, cy + r * 0.8, cx, cy + r);
    ctx.quadraticCurveTo(cx - r * 0.85, cy + r * 0.8, cx - r * 0.85, cy + r * 0.25);
    ctx.lineTo(cx - r * 0.85, cy - r * 0.55);
    ctx.closePath();
  } else if (shape === 'spear') {
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r * 0.62, cy + r * 0.35);
    ctx.lineTo(cx, cy + r * 0.95);
    ctx.lineTo(cx - r * 0.62, cy + r * 0.35);
    ctx.closePath();
  } else if (shape === 'bow') {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else { // cross / mender star
    const w = r * 0.38;
    ctx.moveTo(cx - w, cy - r);
    ctx.lineTo(cx + w, cy - r);
    ctx.lineTo(cx + w, cy - w);
    ctx.lineTo(cx + r, cy - w);
    ctx.lineTo(cx + r, cy + w);
    ctx.lineTo(cx + w, cy + w);
    ctx.lineTo(cx + w, cy + r);
    ctx.lineTo(cx - w, cy + r);
    ctx.lineTo(cx - w, cy + w);
    ctx.lineTo(cx - r, cy + w);
    ctx.lineTo(cx - r, cy - w);
    ctx.lineTo(cx - w, cy - w);
    ctx.closePath();
  }
}

function tokenGlyph(ctx, shape, cx, cy, r, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  if (shape === 'shield') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx, cy + r * 0.55);
    ctx.moveTo(cx - r * 0.42, cy - r * 0.2);
    ctx.lineTo(cx + r * 0.42, cy - r * 0.2);
    ctx.stroke();
  } else if (shape === 'spear') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.8);
    ctx.lineTo(cx, cy + r * 0.62);
    ctx.moveTo(cx - r * 0.3, cy - r * 0.35);
    ctx.lineTo(cx + r * 0.3, cy - r * 0.35);
    ctx.stroke();
  } else if (shape === 'bow') {
    ctx.beginPath();
    ctx.arc(cx - r * 0.15, cy, r * 0.55, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.15 + Math.cos(-Math.PI * 0.42) * r * 0.55, cy + Math.sin(-Math.PI * 0.42) * r * 0.55);
    ctx.lineTo(cx - r * 0.15 + Math.cos(Math.PI * 0.42) * r * 0.55, cy + Math.sin(Math.PI * 0.42) * r * 0.55);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + r * 0.28, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** One sigil token at pixel centre (cx, cy). opts: {alpha, dim, flash, selected, ring} */
export function drawToken(ctx, unit, cx, cy, r = 24, opts = {}) {
  const side = SIDE[unit.side];
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  // ground shadow + base disc
  ctx.fillStyle = 'rgba(2,6,23,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.92, r * 0.95, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  if (opts.ring) {
    ctx.strokeStyle = opts.ring;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.92, r * 1.12, r * 0.38, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  grad.addColorStop(0, side.fill);
  grad.addColorStop(1, side.deep);
  tokenPath(ctx, UNIT_TYPES[unit.type].shape, cx, cy, r);
  ctx.fillStyle = opts.dim ? '#475569' : grad;
  ctx.fill();
  ctx.strokeStyle = opts.selected ? '#fde68a' : side.trim;
  ctx.lineWidth = opts.selected ? 4 : 2.5;
  ctx.stroke();
  tokenGlyph(ctx, UNIT_TYPES[unit.type].shape, cx, cy, r, opts.dim ? '#cbd5e1' : side.text);
  if (opts.flash > 0) {
    tokenPath(ctx, UNIT_TYPES[unit.type].shape, cx, cy, r);
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, opts.flash)})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawUnitOnBoard(ctx, state, unit, time) {
  const visual = state.visual.get(unit.id);
  const centre = tileCenter(unit.x, unit.y);
  const cx = visual ? visual.x : centre.x;
  const cy = (visual ? visual.y : centre.y) - 6;
  const alpha = visual ? visual.alpha : 1;
  if (alpha <= 0) return;
  const selected = state.selectedId === unit.id;
  const bob = selected ? Math.sin(time * 5) * 2.5 : 0;
  const targets = state.targetIds;
  const ring = targets && targets.strikes.has(unit.id) ? '#f87171'
    : targets && targets.heals.has(unit.id) ? '#4ade80' : null;
  drawToken(ctx, unit, cx, cy + bob, 23, {
    alpha, dim: unit.acted && unit.side === 'player' && state.battle.phase === 'player',
    flash: visual ? visual.flash : 0, selected, ring,
  });
  // name + HP bar under the token, inside its tile
  ctx.save();
  ctx.globalAlpha = alpha;
  const label = `${unit.name.replace('Prism ', '')} ${unit.hp}`;
  text(ctx, label, cx, centre.y + 24, 11.5, 'rgba(248,250,252,0.95)', 'center', 700);
  const bw = 46;
  const frac = Math.max(0, unit.hp / unit.maxHp);
  rr(ctx, cx - bw / 2, centre.y + 29, bw, 6, 3);
  ctx.fillStyle = 'rgba(2,6,23,0.65)';
  ctx.fill();
  if (frac > 0) {
    rr(ctx, cx - bw / 2 + 1, centre.y + 30, (bw - 2) * frac, 4, 2);
    ctx.fillStyle = frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#facc15' : '#f87171';
    ctx.fill();
  }
  ctx.restore();
}

// ---- battle screen -------------------------------------------------------

function drawBackground(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#0b1220');
  grad.addColorStop(0.55, '#101c30');
  grad.addColorStop(1, '#0a101d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // faint drifting sigil diamonds
  ctx.save();
  ctx.strokeStyle = 'rgba(45,212,191,0.07)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const x = tileHash(i, 3, 1) * VIEW.width;
    const y = (tileHash(i, 9, 2) * VIEW.height + time * (4 + i)) % (VIEW.height + 60) - 30;
    const r = 14 + tileHash(i, 5, 3) * 30;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function drawTopBar(ctx, state) {
  const b = state.battle;
  panel(ctx, 16, 12, VIEW.width - 32, 60);
  text(ctx, 'GRIDFALL TACTICS', 36, 32, 21, '#5eead4', 'left', 800);
  text(ctx, b.stage.name, 36, 56, 14, MUTED, 'left', 600);
  // phase pill, centre
  const playerPhase = b.phase === 'player';
  const pillW = 380;
  const pillX = VIEW.width / 2 - pillW / 2;
  rr(ctx, pillX, 20, pillW, 44, 22);
  ctx.fillStyle = playerPhase ? 'rgba(13,148,136,0.35)' : 'rgba(190,18,60,0.4)';
  ctx.fill();
  ctx.strokeStyle = playerPhase ? '#2dd4bf' : '#fb7185';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, b.over ? (b.winner === 'player' ? 'VICTORY' : 'DEFEAT')
    : playerPhase ? 'PLAYER PHASE' : 'ENEMY PHASE',
  VIEW.width / 2 - 60, 43, 20, '#f8fafc', 'center', 800);
  text(ctx, `Round ${b.round}`, VIEW.width / 2 + 118, 43, 17, '#fde68a', 'center', 800);
  // force counts, right
  const p = living(b, 'player').length;
  const e = living(b, 'enemy').length;
  text(ctx, `Your sigils ${p}`, VIEW.width - 300, 32, 16, '#5eead4', 'left', 700);
  text(ctx, `Crimson sigils ${e}`, VIEW.width - 300, 56, 16, '#fda4af', 'left', 700);
  button(ctx, state, 'restart', VIEW.width - 148, 22, 56, 40, 'Restart', { size: 13 });
  button(ctx, state, 'menu', VIEW.width - 84, 22, 56, 40, 'Menu', { size: 13 });
}

function drawBoard(ctx, state, time) {
  const b = state.battle;
  // frame
  rr(ctx, BOARD.x - 6, BOARD.y - 6, BOARD.cols * BOARD.tile + 12, BOARD.rows * BOARD.tile + 12, 12);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(94,234,212,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) drawTerrainTile(ctx, b, x, y);
  }
  const selected = b.units.find((u) => u.id === state.selectedId && u.alive);
  if (selected && b.phase === 'player' && !b.over) {
    if (state.mode === 'move') {
      // blue movement tiles
      for (const tile of reachable(b, selected).values()) {
        if (tile.x === selected.x && tile.y === selected.y) continue;
        const px = BOARD.x + tile.x * BOARD.tile;
        const py = BOARD.y + tile.y * BOARD.tile;
        ctx.fillStyle = 'rgba(56,189,248,0.38)';
        ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
        ctx.strokeStyle = 'rgba(125,211,252,0.8)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
      }
      // path preview to the hovered / cursor tile
      const focus = state.hover || state.cursor;
      if (focus) {
        const tile = reachable(b, selected).get(key(focus.x, focus.y));
        if (tile && tile.path.length > 1) {
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 4;
          ctx.setLineDash([2, 9]);
          ctx.lineCap = 'round';
          ctx.beginPath();
          tile.path.forEach((step, i) => {
            const c = tileCenter(step.x, step.y);
            if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
          });
          ctx.stroke();
          ctx.setLineDash([]);
          const end = tileCenter(focus.x, focus.y);
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(end.x, end.y - 6, 27, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    // red strike-range overlay (action mode, or while hovering a target in move mode)
    const hoverUnit = state.hover ? unitAt(b, state.hover.x, state.hover.y) : null;
    const showRange = state.mode === 'action'
      || (hoverUnit && hoverUnit.side === 'enemy' && state.targetIds?.strikes.has(hoverUnit.id));
    if (showRange) {
      for (const tile of rangeTiles(b, selected)) {
        const px = BOARD.x + tile.x * BOARD.tile;
        const py = BOARD.y + tile.y * BOARD.tile;
        ctx.fillStyle = 'rgba(244,63,94,0.45)';
        ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
        ctx.strokeStyle = 'rgba(254,205,211,0.9)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
      }
    }
  }
  // keyboard cursor
  if (state.cursor && b.phase === 'player') {
    const px = BOARD.x + state.cursor.x * BOARD.tile;
    const py = BOARD.y + state.cursor.y * BOARD.tile;
    ctx.strokeStyle = 'rgba(248,250,252,0.9)';
    ctx.lineWidth = 2.5;
    const c = 13;
    for (const [cx, cy, dx, dy] of [[px + 3, py + 3, 1, 1], [px + BOARD.tile - 3, py + 3, -1, 1],
      [px + 3, py + BOARD.tile - 3, 1, -1], [px + BOARD.tile - 3, py + BOARD.tile - 3, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * c, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * c);
      ctx.stroke();
    }
  }
  // units, back row first so tokens overlap naturally
  const sorted = [...b.units].filter((u) => u.alive || state.visual.has(u.id))
    .sort((a, c) => a.y - c.y);
  for (const unit of sorted) drawUnitOnBoard(ctx, state, unit, time);
  // floating damage / heal numbers
  for (const f of state.floaters) {
    const rise = f.t * 44;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
    text(ctx, f.text, f.x, f.y - rise, 24, f.color, 'center', 800);
    ctx.restore();
  }
  // phase banner
  if (state.banner) {
    const a = Math.min(1, state.banner.t * 4, (state.banner.life - state.banner.t) * 3);
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    rr(ctx, BOARD.x + 140, BOARD.y + 218, BOARD.cols * BOARD.tile - 280, 92, 16);
    ctx.fillStyle = 'rgba(2,6,23,0.82)';
    ctx.fill();
    ctx.strokeStyle = state.banner.color;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, state.banner.text, BOARD.x + BOARD.cols * BOARD.tile / 2, BOARD.y + 252, 38, '#f8fafc', 'center', 800);
    text(ctx, state.banner.sub, BOARD.x + BOARD.cols * BOARD.tile / 2, BOARD.y + 286, 16, MUTED, 'center', 600);
    ctx.restore();
  }
}

function drawLegendStrip(ctx, state) {
  const y = 668;
  panel(ctx, 16, y, BOARD.cols * BOARD.tile, 40);
  const items = [
    ['.', 'Plain'], ['F', 'Forest +2 DEF'], ['H', 'Hill +2 ATK/+1 RNG'],
    ['+', 'Fort +3 DEF, heals'], ['~', 'Water'], ['#', 'Wall'],
  ];
  let x = 32;
  text(ctx, 'TERRAIN', x, y + 21, 12, MUTED, 'left', 800);
  x += 62;
  for (const [ch, label] of items) {
    ctx.fillStyle = TILE_FILL[ch][0];
    rr(ctx, x, y + 9, 22, 22, 5);
    ctx.fill();
    ctx.strokeStyle = PANEL_EDGE;
    ctx.stroke();
    if (ch === 'F') text(ctx, '▲', x + 11, y + 21, 12, '#4ade80', 'center', 800);
    if (ch === 'H') text(ctx, '⌃', x + 11, y + 22, 15, '#fef3c7', 'center', 800);
    if (ch === '+') text(ctx, '◆', x + 11, y + 21, 12, '#fbbf24', 'center', 800);
    if (ch === '~') text(ctx, '≈', x + 11, y + 21, 14, '#7dd3fc', 'center', 800);
    if (ch === '#') text(ctx, '▦', x + 11, y + 21, 12, '#cbd5e1', 'center', 800);
    x += 27;
    text(ctx, label, x, y + 21, 13.5, INK, 'left', 600);
    x += ctx.measureText(label).width + 20;
  }
}

function rosterColumn(ctx, state, side, x, y, w) {
  const b = state.battle;
  text(ctx, side === 'player' ? 'YOUR SIGILS' : 'CRIMSON SIGILS', x, y, 12.5,
    side === 'player' ? '#5eead4' : '#fda4af', 'left', 800);
  const units = b.units.filter((u) => u.side === side);
  units.forEach((unit, i) => {
    const ry = y + 16 + i * 27;
    const isSel = state.selectedId === unit.id;
    if (isSel) {
      rr(ctx, x - 5, ry - 12, w + 8, 25, 7);
      ctx.fillStyle = 'rgba(45,212,191,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(45,212,191,0.6)';
      ctx.stroke();
    }
    ctx.save();
    if (!unit.alive) ctx.globalAlpha = 0.35;
    drawToken(ctx, unit, x + 12, ry, 10, { dim: unit.acted && side === 'player' && b.phase === 'player' });
    text(ctx, unit.name.replace('Prism ', ''), x + 28, ry, 13.5, INK, 'left', 700);
    // mini HP bar
    const bw = 52;
    rr(ctx, x + w - bw - 34, ry - 4, bw, 8, 4);
    ctx.fillStyle = 'rgba(2,6,23,0.7)';
    ctx.fill();
    const frac = Math.max(0, unit.hp / unit.maxHp);
    if (frac > 0) {
      rr(ctx, x + w - bw - 33, ry - 3, (bw - 2) * frac, 6, 3);
      ctx.fillStyle = frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#facc15' : '#f87171';
      ctx.fill();
    }
    text(ctx, `${unit.hp}/${unit.maxHp}`, x + w, ry, 12, MUTED, 'right', 700);
    ctx.restore();
    // state mark: ready dot / done check / fallen cross. "Done" only counts during the
    // unit's own phase — acted flags reset when its side's next phase begins.
    const done = unit.acted && side === b.phase;
    const mark = !unit.alive ? '✕' : done ? '✓' : '●';
    const markColor = !unit.alive ? '#64748b' : done ? '#4ade80'
      : side === b.phase ? '#fde68a' : '#475569';
    text(ctx, mark, x + w - bw - 46, ry, 12, markColor, 'center', 800);
  });
  return y + 16 + units.length * 27;
}

function statLine(ctx, x, y, label, value, color = INK) {
  text(ctx, label, x, y, 12, MUTED, 'left', 800);
  text(ctx, value, x, y + 19, 18, color, 'left', 800);
}

function drawSidePanel(ctx, state) {
  const b = state.battle;
  const x = PANEL.x, w = PANEL.width;
  panel(ctx, x, PANEL.y, w, PANEL.height);
  // objective
  text(ctx, 'OBJECTIVE', x + 18, PANEL.y + 20, 12, MUTED, 'left', 800);
  text(ctx, b.stage.objective, x + 18, PANEL.y + 42, 15.5, INK, 'left', 600);
  // turn order
  const orderY = PANEL.y + 76;
  text(ctx, `TURN ORDER — ROUND ${b.round}`, x + 18, orderY, 13, '#fde68a', 'left', 800);
  text(ctx, b.phase === 'player' ? '● ready   ✓ done' : 'crimson is moving…',
    x + w - 18, orderY, 12, MUTED, 'right', 600);
  const colW = (w - 48) / 2;
  const bottomL = rosterColumn(ctx, state, 'player', x + 18, orderY + 24, colW);
  const bottomR = rosterColumn(ctx, state, 'enemy', x + 30 + colW, orderY + 24, colW);
  const cardY = Math.max(bottomL, bottomR) + 14;
  drawInfoCard(ctx, state, x + 14, cardY, w - 28, 148);
  // battle log
  const logY = cardY + 158;
  text(ctx, 'BATTLE LOG', x + 18, logY, 12, MUTED, 'left', 800);
  b.log.slice(-2).forEach((line, i) => {
    text(ctx, line, x + 18, logY + 20 + i * 19, 13.5, i === 1 ? INK : MUTED, 'left', 500);
  });
  // action buttons
  const selected = b.units.find((u) => u.id === state.selectedId && u.alive);
  const canAct = b.phase === 'player' && !b.over && !state.busy;
  const btnY = PANEL.y + PANEL.height - 96;
  const third = (w - 28 - 16) / 3;
  button(ctx, state, 'wait', x + 14, btnY, third, 38, 'Wait  (W)',
    { enabled: canAct && !!selected, size: 15 });
  button(ctx, state, 'undo', x + 14 + third + 8, btnY, third, 38, 'Undo move',
    { enabled: canAct && state.mode === 'action' && !!state.undoTile, size: 15 });
  button(ctx, state, 'help', x + 14 + (third + 8) * 2, btnY, third, 38, 'Help  (H)', { size: 15 });
  button(ctx, state, 'endturn', x + 14, btnY + 46, w - 28, 44,
    b.phase === 'player' ? 'END TURN  (Space)' : 'ENEMY PHASE…',
    { primary: true, enabled: canAct, size: 19 });
}

function drawInfoCard(ctx, state, x, y, w, h) {
  const b = state.battle;
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.stroke();
  const selected = b.units.find((u) => u.id === state.selectedId && u.alive);
  const hoverUnit = state.hover ? unitAt(b, state.hover.x, state.hover.y) : null;
  // forecast takes over the card while a strike target is hovered
  if (selected && hoverUnit && hoverUnit.side === 'enemy' && state.targetIds?.strikes.has(hoverUnit.id)) {
    const f = forecast(b, selected, hoverUnit);
    text(ctx, 'COMBAT FORECAST', x + 16, y + 20, 12.5, '#fda4af', 'left', 800);
    text(ctx, 'click to strike — exact, no luck', x + w - 16, y + 20, 12, MUTED, 'right', 600);
    drawToken(ctx, selected, x + 44, y + 66, 26, {});
    drawToken(ctx, hoverUnit, x + w - 44, y + 66, 26, {});
    text(ctx, selected.name, x + 44, y + 108, 14, '#5eead4', 'center', 800);
    text(ctx, hoverUnit.name, x + w - 44, y + 108, 14, '#fda4af', 'center', 800);
    text(ctx, `HP ${selected.hp} → ${f.attackerAfter}`, x + 44, y + 128, 13.5,
      f.counterFells ? '#f87171' : INK, 'center', 700);
    text(ctx, `HP ${hoverUnit.hp} → ${f.defenderAfter}`, x + w - 44, y + 128, 13.5,
      f.fells ? '#4ade80' : INK, 'center', 700);
    text(ctx, `-${f.damage}`, x + w / 2 - 78, y + 56, 30, '#fbbf24', 'center', 800);
    text(ctx, '▶', x + w / 2 - 34, y + 58, 18, MUTED, 'center', 800);
    text(ctx, f.counter > 0 ? `counter -${f.counter}` : 'no counter',
      x + w / 2 + 34, y + 56, 16, f.counter > 0 ? '#f87171' : '#4ade80', 'center', 800);
    if (f.fells) text(ctx, 'FELLS THE SIGIL', x + w / 2, y + 92, 14, '#4ade80', 'center', 800);
    else if (selected.charge > 0 && selected.movedTiles >= 3) {
      text(ctx, 'charge bonus active', x + w / 2, y + 92, 13, '#fde68a', 'center', 700);
    }
    return;
  }
  const focus = hoverUnit || selected;
  if (focus) {
    const t = TERRAIN[b.stage.map[focus.y][focus.x]];
    drawToken(ctx, focus, x + 42, y + 52, 27, { dim: focus.acted && focus.side === 'player' });
    text(ctx, focus.name, x + 84, y + 30, 20, focus.side === 'player' ? '#5eead4' : '#fda4af', 'left', 800);
    text(ctx, `${UNIT_TYPES[focus.type].blurb}`, x + 84, y + 53, 12.5, MUTED, 'left', 500);
    text(ctx, `on ${t.name} — ${t.blurb}`, x + 84, y + 72, 12.5, '#fde68a', 'left', 600);
    const range = focus.minRange === focus.maxRange ? `${focus.maxRange}` : `${focus.minRange}-${focus.maxRange}`;
    const stats = [
      ['HP', `${focus.hp}/${focus.maxHp}`], ['ATK', `${focus.atk}`], ['DEF', `${focus.def}`],
      ['MOVE', `${focus.move}`], ['RANGE', range],
      focus.healPower > 0 ? ['HEAL', `${focus.healPower}`] : ['STATE', focus.acted ? 'done' : 'ready'],
    ];
    stats.forEach(([label, value], i) => {
      statLine(ctx, x + 20 + i * ((w - 36) / 6), y + 102, label, value);
    });
    return;
  }
  // nothing selected: terrain readout + prompt
  const tile = state.hover || state.cursor;
  text(ctx, b.phase === 'player' ? 'Select a teal sigil to move it.' : 'The crimson sigils are moving…',
    x + 16, y + 24, 16, INK, 'left', 700);
  if (tile) {
    const t = terrainAt(b, tile.x, tile.y);
    text(ctx, `${t.name} (${tile.x + 1}, ${tile.y + 1})`, x + 16, y + 58, 17, '#fde68a', 'left', 800);
    text(ctx, t.blurb, x + 16, y + 82, 14, MUTED, 'left', 500);
  }
  text(ctx, 'Blue tiles = movement · Red ring = can strike · Green ring = can heal',
    x + 16, y + 118, 13, MUTED, 'left', 600);
}

// ---- title / finish / help ----------------------------------------------

function starRow(ctx, cx, cy, stars, size = 20) {
  for (let i = 0; i < 3; i++) {
    text(ctx, '★', cx + (i - 1) * (size + 8), cy, size, i < stars ? '#fbbf24' : '#334155', 'center', 800);
  }
}

function drawTitle(ctx, state, time) {
  text(ctx, 'GRIDFALL', VIEW.width / 2, 86, 84, '#f8fafc', 'center', 800);
  text(ctx, 'T A C T I C S', VIEW.width / 2, 140, 34, '#5eead4', 'center', 800);
  text(ctx, 'Command geometric sigils across shattered sky-isles. Out-position the crimson host —',
    VIEW.width / 2, 178, 17, MUTED, 'center', 500);
  text(ctx, 'every forecast is exact, so victory is pure positioning. No luck, no sound, just tactics.',
    VIEW.width / 2, 202, 17, MUTED, 'center', 500);
  // hero tokens facing off
  const demo = (type, side) => ({ type, side, name: '', hp: 1, maxHp: 1, acted: false });
  const bob = Math.sin(time * 2) * 4;
  drawToken(ctx, demo('vanguard', 'player'), 150, 108 + bob, 40, {});
  drawToken(ctx, demo('archer', 'player'), 248, 128 - bob, 34, {});
  drawToken(ctx, demo('mender', 'player'), 96, 168 - bob, 30, {});
  drawToken(ctx, demo('vanguard', 'enemy'), VIEW.width - 150, 108 - bob, 40, {});
  drawToken(ctx, demo('lancer', 'enemy'), VIEW.width - 248, 128 + bob, 34, {});
  drawToken(ctx, demo('archer', 'enemy'), VIEW.width - 96, 168 + bob, 30, {});

  // stage cards
  const cardW = 372, cardH = 196, gap = 28;
  const startX = VIEW.width / 2 - (cardW * 3 + gap * 2) / 2;
  STAGES.forEach((stage, i) => {
    const x = startX + i * (cardW + gap);
    const y = 238;
    const locked = i > state.unlocked;
    const hot = !locked && state.hoverPx && state.hoverPx.x >= x && state.hoverPx.x <= x + cardW
      && state.hoverPx.y >= y && state.hoverPx.y <= y + cardH;
    panel(ctx, x, y, cardW, cardH, hot ? 'rgba(19,45,54,0.95)' : PANEL_BG);
    if (hot) {
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2;
      rr(ctx, x, y, cardW, cardH, 10);
      ctx.stroke();
    }
    text(ctx, stage.name, x + 20, y + 28, 18, locked ? '#64748b' : '#f8fafc', 'left', 800);
    starRow(ctx, x + cardW - 48, y + 140, state.stars[i] || 0, 16);
    // mini map preview
    const cell = 13;
    const mx = x + 20, my = y + 52;
    stage.map.forEach((row, ry) => {
      [...row].forEach((ch, rx) => {
        ctx.fillStyle = TILE_FILL[ch][(rx + ry) % 2];
        ctx.fillRect(mx + rx * cell, my + ry * cell, cell - 1, cell - 1);
      });
    });
    for (const [type, ux, uy] of stage.player) {
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(mx + ux * cell + cell / 2, my + uy * cell + cell / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [type, ux, uy] of stage.enemy) {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(mx + ux * cell + cell / 2, my + uy * cell + cell / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    const infoX = x + 20 + BOARD.cols * cell + 18;
    text(ctx, `${stage.player.length} sigils vs ${stage.enemy.length}`, infoX, y + 66, 15, INK, 'left', 700);
    text(ctx, `3★ par: ${stage.par} rounds`, infoX, y + 92, 14, MUTED, 'left', 600);
    text(ctx, locked ? 'Win the previous' : 'Click to deploy', infoX, y + 122, 14,
      locked ? '#64748b' : '#5eead4', 'left', 700);
    if (locked) text(ctx, 'stage to unlock', infoX, y + 144, 14, '#64748b', 'left', 600);
    text(ctx, stage.objective, x + 20, y + cardH - 18, 13.5, MUTED, 'left', 500);
    state.buttons.push({ id: `stage-${i}`, x, y, w: cardW, h: cardH, enabled: !locked });
  });

  // how to play + roster
  const boxY = 462, boxH = 196;
  panel(ctx, startX, boxY, 560, boxH);
  text(ctx, 'HOW TO PLAY', startX + 20, boxY + 26, 15, '#fde68a', 'left', 800);
  const lines = [
    'Click a sigil, click a blue tile to move, then strike a red-ringed foe.',
    'Hover a foe for the exact combat forecast — damage and counterattack.',
    'Forest gives cover, hills extend range, forts heal. Protect your Mender.',
    'Tab cycles units · Space ends turn · Esc cancels · H help · R restart.',
  ];
  lines.forEach((line, i) => text(ctx, line, startX + 20, boxY + 60 + i * 30, 15.5, INK, 'left', 500));

  const rosterX = startX + 588;
  panel(ctx, rosterX, boxY, cardW * 3 + gap * 2 - 588, boxH);
  text(ctx, 'YOUR SIGILS', rosterX + 20, boxY + 26, 15, '#5eead4', 'left', 800);
  Object.entries(UNIT_TYPES).forEach(([type, t], i) => {
    const ry = boxY + 58 + i * 36;
    drawToken(ctx, { type, side: 'player', name: '', hp: 1, maxHp: 1, acted: false }, rosterX + 34, ry, 15, {});
    text(ctx, t.playerName, rosterX + 62, ry, 15, INK, 'left', 700);
    const range = t.minRange === t.maxRange ? `${t.maxRange}` : `${t.minRange}-${t.maxRange}`;
    text(ctx, `HP ${t.hp} · ATK ${t.atk} · DEF ${t.def} · MOVE ${t.move} · RNG ${range}`,
      rosterX + 196, ry, 14, MUTED, 'left', 600);
  });
  text(ctx, `Seed ${state.seed} — add ?seed=N to the address for a shareable battle.`,
    VIEW.width / 2, 692, 14, '#64748b', 'center', 500);
}

function drawFinish(ctx, state) {
  const b = state.battle;
  ctx.fillStyle = 'rgba(2,6,23,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 620, h = 470;
  const x = VIEW.width / 2 - w / 2, y = VIEW.height / 2 - h / 2;
  panel(ctx, x, y, w, h, 'rgba(13,25,43,0.97)');
  ctx.strokeStyle = b.winner === 'player' ? '#2dd4bf' : '#fb7185';
  ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 12);
  ctx.stroke();
  const won = b.winner === 'player';
  text(ctx, won ? 'VICTORY' : 'DEFEAT', VIEW.width / 2, y + 62, 58, won ? '#5eead4' : '#fda4af', 'center', 800);
  text(ctx, won ? `${b.stage.short} is yours. The isles hold.` : 'Your sigils fade. Reposition and try again.',
    VIEW.width / 2, y + 108, 17, MUTED, 'center', 500);
  if (won) starRow(ctx, VIEW.width / 2, y + 152, state.finishStars, 40);
  const rows = [
    ['Rounds', `${b.round}  (3★ par ${b.stage.par})`],
    ['Sigils lost', `${b.stats.playerLost} of ${b.stage.player.length}`],
    ['Crimson felled', `${b.stats.enemyLost} of ${b.stage.enemy.length}`],
    ['Damage dealt', `${b.stats.damageDealt}`],
    ['Healing done', `${b.stats.healingDone}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 196 + i * 34;
    text(ctx, label, x + 90, ry, 17, MUTED, 'left', 600);
    text(ctx, value, x + w - 90, ry, 17, INK, 'right', 800);
  });
  const btnY = y + h - 72;
  const hasNext = won && b.stageIndex < STAGES.length - 1;
  if (hasNext) {
    button(ctx, state, 'next', x + 60, btnY, 220, 48, 'Next Stage ▶', { primary: true, size: 18 });
    button(ctx, state, 'replay', x + 296, btnY, 130, 48, 'Replay', { size: 16 });
    button(ctx, state, 'menu', x + 442, btnY, 118, 48, 'Menu', { size: 16 });
  } else {
    button(ctx, state, 'replay', x + 110, btnY, 190, 48, won ? 'Play Again' : 'Try Again',
      { primary: true, size: 18 });
    button(ctx, state, 'menu', x + 320, btnY, 190, 48, 'Stage Select', { size: 16 });
  }
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.78)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 760, h = 470;
  const x = VIEW.width / 2 - w / 2, y = VIEW.height / 2 - h / 2;
  panel(ctx, x, y, w, h, 'rgba(13,25,43,0.97)');
  text(ctx, 'HOW TO PLAY', VIEW.width / 2, y + 44, 32, '#fde68a', 'center', 800);
  HELP_LINES.forEach(([label, line], i) => {
    const ry = y + 96 + i * 36;
    text(ctx, label, x + 48, ry, 16, '#5eead4', 'left', 800);
    text(ctx, line, x + 168, ry, 16, INK, 'left', 500);
  });
  button(ctx, state, 'close-help', VIEW.width / 2 - 90, y + h - 66, 180, 44, 'Close  (H)', { primary: true, size: 17 });
}

/** Draw the whole frame for `state` at animation time `time` (seconds). */
export function draw(ctx, state, time) {
  state.buttons = [];
  drawBackground(ctx, time);
  if (state.screen === 'title') {
    drawTitle(ctx, state, time);
  } else {
    drawTopBar(ctx, state);
    drawBoard(ctx, state, time);
    drawLegendStrip(ctx, state);
    drawSidePanel(ctx, state);
    if (state.screen === 'finish') drawFinish(ctx, state);
  }
  if (state.help) drawHelp(ctx, state);
}
