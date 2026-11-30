// Shared stage geometry, palette, material table and screenshot staging sizes.
// The stage is a 1280x480 logical window (the shape of every screenshot), scaled to
// the real window by renderer.js. Nothing here measures the screen.

export const STAGE = Object.freeze({ width: 1280, height: 480, floorY: 444, wallX: 8 });

/** Simulation runs on a fixed 1/60 s step; substeps keep stacks and splashes stable. */
export const TICK = 1 / 60;
export const SUBSTEPS = 5;
export const GRAVITY_Y = 900;

/** Hard limits: the world is a grid, so the cell budget is the body budget. */
export const GRID_CELL = 6;
export const MAX_CELLS = 42000;
export const MAX_SPARKS = 2600;
export const MAX_SOLIDS = 1200;

/** Pointer brush sized in cells. */
export const BRUSH = Object.freeze({ min: 2, max: 20, start: 7 });

/** Palette. Midnight slate stage, warm dunes, neon water, amber fire. */
export const PALETTE = Object.freeze({
  skyTop: '#0b1020',
  skyMid: '#141c34',
  skyLow: '#1d2744',
  glow: '#2b6be0',
  fog: '#31406b',
  floor: '#10182b',
  floorEdge: '#3a5a96',
  rail: '#456aa8',
  ruler: '#22304f',
  ink: '#e7eefc',
  inkDim: '#8ca0c4',
  panel: 'rgba(9,14,27,0.86)',
  panelEdge: '#2b3f66',
  accent: '#4fc3ff',
  accentSoft: '#a9e6ff',
  warn: '#ffb648',
  danger: '#ff6b7a',
  good: '#66e6a5',
});

/** Materials. `key` doubles as the hotkey, 1-7. */
export const MATERIALS = Object.freeze([
  { key: 'sand', name: 'Sand', kind: 'granule', hue: 42, sat: 86, light: 64, hueSpread: 13, lightSpread: 16, density: 1.0, flux: 0.42, tint: '#efb75e' },
  { key: 'water', name: 'Water', kind: 'liquid', hue: 199, sat: 78, light: 60, hueSpread: 13, lightSpread: 9, density: 0.62, flux: 0.34, tint: '#45c6ff' },
  { key: 'wood', name: 'Wood', kind: 'solid', hue: 27, sat: 56, light: 41, hueSpread: 7, lightSpread: 7, density: 0.8, flux: 0.1, grain: '#b98a55', tint: '#c08850' },
  { key: 'stone', name: 'Stone', kind: 'solid', hue: 220, sat: 15, light: 48, hueSpread: 7, lightSpread: 12, density: 1.0, flux: 0.06, grain: '#8b9bb6', tint: '#7c8aa3' },
  { key: 'ice', name: 'Ice', kind: 'solid', hue: 188, sat: 74, light: 74, hueSpread: 8, lightSpread: 8, density: 1.1, flux: 0.08, grain: '#e3fbff', tint: '#8fe3f7' },
  { key: 'steel', name: 'Steel', kind: 'solid', hue: 213, sat: 30, light: 63, hueSpread: 4, lightSpread: 10, density: 1.6, flux: 0.02, grain: '#d2e9ff', tint: '#a8c4e6' },
  { key: 'tnt', name: 'TNT', kind: 'solid', hue: 357, sat: 80, light: 52, hueSpread: 9, lightSpread: 9, density: 0.9, flux: 0.05, grain: '#ffd0a8', tint: '#ff5a6e' },
  { key: 'lava', name: 'Lava', kind: 'liquid', hue: 21, sat: 97, light: 53, hueSpread: 15, lightSpread: 11, density: 1.25, flux: 0.3, burning: true, tint: '#ff7a2b' },
  { key: 'fire', name: 'Fire', kind: 'granule', hue: 33, sat: 100, light: 67, hueSpread: 20, lightSpread: 14, density: 0.05, flux: 0.7, burning: true, tint: '#ffb648' },
]);

export const MATERIAL_INDEX = Object.freeze(
  Object.fromEntries(MATERIALS.map((material, index) => [material.key, index])),
);

export const DEFAULT_MATERIAL = 0;

/** Gravity, drag and heat constants, kept out of the hot loops' literals. */
export const PHYSICS = Object.freeze({
  granuleSlump: [0.62, 0.34],
  liquidSpread: [0.58, 0.26],
  solidShove: 0.34,
  solidDrift: [0.55, 0.2],
  terminalFall: 2.6,
  lavaTerminalFall: 1.1,
  igniteChance: 0.32,
  fuseChance: 0.05,
  flameLife: [16, 30],
  flameRise: 0.42,
  steamLife: [30, 52],
  floatChance: 0.06,
  sparkRise: 0.5,
});

/** Blast tuning for TNT: a core of fire, rings of pressure, thrown shards. */
export const BLAST = Object.freeze({
  radius: 26,
  shove: 22,
  sparks: 130,
  chainDepth: 3,
  crater: 0.85,
  shake: 9,
});

/** Screenshot staging: fixed seed and fixed step counts so two renders match. */
export const STAGE_SEED = 20261130;
export const SHOT_STEPS = Object.freeze({ settle: 150, flow: 300, blast: 54, tower: 96 });

/** Scene ids used by ?scene= for the screenshots (name order is the cover order). */
export const SCENES = Object.freeze(['01-dune-collapse', '02-lava-delta', '03-blast', '04-tower']);