// Gridfall Tactics — static data: canvas layout, terrain, unit types, and the three stages.
// Everything here is plain data so the engine (engine.js) can run headless in Node for tests,
// and the renderer can share exactly the same numbers the rules use.

export const VIEW = { width: 1280, height: 720 };
export const BOARD = { x: 16, y: 84, tile: 72, cols: 11, rows: 8 };
export const PANEL = { x: 824, y: 84, width: 440, height: 576 };

// Terrain keyed by the character used in stage maps.
//   move  — movement points spent entering the tile (Infinity = impassable)
//   def   — defense bonus for a unit standing on it
//   atk   — attack bonus for a unit standing on it
//   range — extra maximum attack range for a unit standing on it
//   heal  — HP restored at the start of the owner's phase
export const TERRAIN = {
  '.': { name: 'Plain', move: 1, def: 0, atk: 0, range: 0, heal: 0, blurb: 'Open ground. No bonus.' },
  F: { name: 'Forest', move: 2, def: 2, atk: 0, range: 0, heal: 0, blurb: 'Cover: +2 DEF. Costs 2 to enter.' },
  H: { name: 'Hill', move: 2, def: 1, atk: 2, range: 1, heal: 0, blurb: 'High ground: +2 ATK, +1 DEF, +1 range.' },
  '~': { name: 'Water', move: Infinity, def: 0, atk: 0, range: 0, heal: 0, blurb: 'Impassable.' },
  '#': { name: 'Wall', move: Infinity, def: 0, atk: 0, range: 0, heal: 0, blurb: 'Impassable. Blocks movement.' },
  '+': { name: 'Fort', move: 1, def: 3, atk: 1, range: 0, heal: 2, blurb: '+3 DEF, +1 ATK, heals 2 HP if uncontested.' },
};

// Unit types. Both sides field the same four archetypes under different names; the token shape
// is the archetype, the colour is the side. Tokens are abstract geometric sigils — no faces.
//   minRange/maxRange — Manhattan distance band the unit can strike (archer cannot hit adjacent)
//   heal — HP restored when this type uses its action on an ally instead of attacking (0 = none)
//   charge — bonus damage when the unit moved at least 3 tiles before striking
export const UNIT_TYPES = {
  vanguard: {
    shape: 'shield', hp: 27, atk: 9, def: 4, move: 4, minRange: 1, maxRange: 1, heal: 0, charge: 0,
    playerName: 'Vanguard', enemyName: 'Brute',
    blurb: 'Armoured front line. Holds forts and chokes.',
  },
  lancer: {
    shape: 'spear', hp: 20, atk: 8, def: 2, move: 6, minRange: 1, maxRange: 1, heal: 0, charge: 3,
    playerName: 'Lancer', enemyName: 'Stinger',
    blurb: 'Fast striker. +3 damage after moving 3+ tiles.',
  },
  archer: {
    shape: 'bow', hp: 17, atk: 8, def: 1, move: 4, minRange: 2, maxRange: 3, heal: 0, charge: 0,
    playerName: 'Prism Archer', enemyName: 'Hexbow',
    blurb: 'Strikes at range 2-3 (4 from a hill). Weak up close.',
  },
  mender: {
    shape: 'cross', hp: 18, atk: 5, def: 2, move: 5, minRange: 1, maxRange: 2, heal: 10, charge: 0,
    playerName: 'Mender', enemyName: 'Warden',
    blurb: 'Restores 10 HP to an ally at range 1-2, or pokes for 5.',
  },
};

export const SIDE = {
  player: { label: 'Your Sigils', fill: '#14b8a6', deep: '#0f766e', trim: '#fbbf24', text: '#ecfdf5' },
  enemy: { label: 'Crimson Sigils', fill: '#e11d48', deep: '#9f1239', trim: '#fda4af', text: '#fff1f2' },
};

// Three hand-built stages. Map rows are 11 wide, 8 tall. Player deploys on the left,
// the crimson sigils on the right. `par` is the round count for a 3-star clear.
export const STAGES = [
  {
    id: 'crossing',
    name: 'Stage 1 — Verdant Crossing',
    short: 'Verdant Crossing',
    objective: 'Defeat all 5 crimson sigils.',
    par: 7,
    map: [
      '..F....F...',
      '.F..HH...F.',
      '....HH..~~.',
      '..F....~...',
      '...+...~.F.',
      '..F....~~..',
      '.F..HH...F.',
      '..F....F...',
    ],
    player: [
      ['vanguard', 1, 3], ['vanguard', 1, 5], ['lancer', 0, 4],
      ['archer', 0, 2], ['mender', 0, 6],
    ],
    enemy: [
      ['vanguard', 9, 3], ['lancer', 10, 4], ['archer', 10, 2],
      ['mender', 10, 6], ['lancer', 9, 5],
    ],
  },
  {
    id: 'causeway',
    name: 'Stage 2 — Shattered Causeway',
    short: 'Shattered Causeway',
    objective: 'Cross the broken bridge. Defeat all 5 crimson sigils.',
    par: 7,
    map: [
      '..F.~~..F..',
      '.F......H..',
      '....~~..#..',
      '..F.....#F.',
      '...+.......',
      '.H..~~..F..',
      '....~~..H..',
      '..F.~~...F.',
    ],
    player: [
      ['vanguard', 1, 3], ['vanguard', 1, 4], ['lancer', 0, 2],
      ['archer', 0, 5], ['mender', 0, 4], ['lancer', 1, 6],
    ],
    enemy: [
      ['vanguard', 8, 3], ['vanguard', 9, 4], ['lancer', 10, 2],
      ['archer', 9, 1], ['mender', 10, 5],
    ],
  },
  {
    id: 'crown',
    name: 'Stage 3 — Crown of Isles',
    short: 'Crown of Isles',
    objective: 'Take the twin forts. Defeat all 6 crimson sigils.',
    par: 8,
    map: [
      '.F..#..#..F',
      '..H.#++.H..',
      '....#..#...',
      '.F......F..',
      '..F....F...',
      '....#..#...',
      '..H.#++.H..',
      '.F..#..#..F',
    ],
    player: [
      ['vanguard', 1, 3], ['vanguard', 1, 4], ['lancer', 0, 2], ['lancer', 0, 5],
      ['archer', 0, 3], ['mender', 0, 4], ['archer', 1, 6],
    ],
    enemy: [
      ['vanguard', 9, 3], ['vanguard', 9, 4], ['lancer', 10, 2], ['lancer', 10, 5],
      ['archer', 10, 3], ['mender', 10, 4],
    ],
  },
];

export const HELP_LINES = [
  ['Goal', 'Defeat every crimson sigil before yours fall.'],
  ['Select', 'Click a teal sigil (or Tab to cycle). Blue tiles are where it can move.'],
  ['Move', 'Click a blue tile. The dotted line previews the path. Undo takes it back.'],
  ['Attack', 'Red-ringed enemies can be struck. Hover one to see the exact forecast,'],
  ['', 'including the counterattack. Click to strike.'],
  ['Heal', 'The Mender clicks a green-ringed ally to restore 10 HP.'],
  ['Terrain', 'Forest +2 DEF · Hill +2 ATK/+1 range · Fort +3 DEF and heals 2.'],
  ['Keys', 'Tab next unit · Arrows move cursor · Enter confirm · W wait'],
  ['', 'Space / E end turn · Esc cancel · H help · R restart · M menu'],
];
