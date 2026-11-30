// Staged scenes for the screenshots and for the scene menu (?scene=...). Each one
// paints a full stage of grains by hand on the grid, then the caller runs a fixed
// number of ticks, so the picture is a real frame of this game's own simulation.

import { STAGE, MATERIALS, MATERIAL_INDEX, SHOT_STEPS, STAGE_SEED } from './config.js';
import { createSandbox } from './sandbox.js';
import { makeRandom } from './mathlib.js';

function fireAt(sandbox, col, row, size = 4) {
  const fire = MATERIAL_INDEX.fire + 1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (sandbox.random() < 0.4) continue;
      sandbox.write(sandbox.index(col + x, row - y), fire, 20 + Math.floor(sandbox.random() * 22));
    }
  }
}

function fill(sandbox, col, row, width, height, key, jitter = 0) {
  const id = MATERIAL_INDEX[key] + 1;
  for (let y = row; y < row + height; y += 1) {
    if (y < 1 || y >= sandbox.rows - 1) continue;
    for (let x = col; x < col + width; x += 1) {
      if (x < 1 || x >= sandbox.cols - 1) continue;
      if (jitter && sandbox.random() < jitter) continue;
      sandbox.write(sandbox.index(x, y), id, 0);
    }
  }
}

function ring(sandbox, cx, cy, outer, inner, key) {
  const material = MATERIAL_INDEX[key] + 1;
  for (let y = -outer; y <= outer; y += 1) {
    for (let x = -outer; x <= outer; x += 1) {
      const dist = Math.hypot(x, y);
      if (dist > outer || dist < inner) continue;
      sandbox.write(sandbox.index(cx + x, cy + y), material, 0);
    }
  }
}

function moundOn(sandbox, cx, baseRow, halfWidth, height, key) {
  const material = MATERIAL_INDEX[key] + 1;
  for (let dy = 0; dy < height; dy += 1) {
    const spread = Math.max(1, Math.round(halfWidth * (1 - dy / height)));
    for (let dx = -spread; dx <= spread; dx += 1) {
      if (Math.abs(dx) === spread && sandbox.random() < 0.45) continue;
      sandbox.write(sandbox.index(cx + dx, baseRow - dy), material, 0);
    }
  }
}

/** A bridge of planks and stone piers over a water channel. */
function bridge(sandbox, cx, deckRow, span) {
  fill(sandbox, cx - span, deckRow, span * 2, 2, 'wood', 0.2);
  fill(sandbox, cx - span, deckRow - 8, 3, 8, 'stone');
  fill(sandbox, cx + span - 3, deckRow - 8, 3, 8, 'stone');
  fill(sandbox, cx - span, deckRow + 2, span * 2, 1, 'steel', 0);
}

/** Solar panels, timber posts and a TNT bundle on the deck. */
function deckDressing(sandbox, cx, deckRow) {
  for (const x of [-26, -12, 12, 26]) fill(sandbox, cx + x, deckRow - 12, 1, 12, 'wood', 0);
  fill(sandbox, cx - 22, deckRow - 20, 44, 5, 'steel', 0.05);
  fill(sandbox, cx - 18, deckRow - 19, 12, 3, 'ice', 0.1);
  fill(sandbox, cx + 4, deckRow - 19, 14, 3, 'ice', 0.1);
  fill(sandbox, cx - 2, deckRow - 2, 4, 2, 'tnt', 0);
}

/** 07-dune-collapse: a deep sand dune pouring onto a small village of timber and stone. */
export function sceneDuneCollapse(seed = STAGE_SEED) {
  const sandbox = createSandbox(seed);
  const col = (x) => Math.round(x / sandbox.cell);
  const row = (y) => Math.round(y / sandbox.cell);
  const base = sandbox.floorRow - 1;

  fill(sandbox, 1, base - 3, sandbox.cols - 2, 3, 'stone');
  fill(sandbox, 1, base - 1, sandbox.cols - 2, 1, 'sand');

  // Village: timber huts on the left, a stone hall on the right.
  for (const hut of [col(150), col(268), col(380)]) {
    fill(sandbox, hut - 9, base - 16, 18, 12, 'wood', 0.05);
    ring(sandbox, hut, base - 20, 13, 9, 'wood');
    fill(sandbox, hut - 13, base - 5, 26, 4, 'stone');
  }
  fill(sandbox, col(520), base - 34, 46, 30, 'stone', 0.05);
  fill(sandbox, col(530), base - 44, 26, 10, 'stone', 0.05);
  fill(sandbox, col(514), base - 18, 5, 14, 'iron' in MATERIAL_INDEX ? 'steel' : 'wood');

  // The dune: a fat overhanging wall of sand, already slumping.
  moundOn(sandbox, col(760), base - 1, 210, 64, 'sand');
  moundOn(sandbox, col(880), base - 1, 170, 78, 'sand');
  moundOn(sandbox, col(1010), base - 1, 150, 58, 'sand');
  fill(sandbox, col(700), base - 62, 180, 40, 'sand', 0.03);
  fill(sandbox, col(905), base - 96, 220, 60, 'sand', 0.02);

  // Pebbles and a lone pine that the sand is swallowing.
  fill(sandbox, col(640), base - 2, 3, 2, 'stone');
  fill(sandbox, col(1180), base - 30, 2, 28, 'wood');
  fill(sandbox, col(1172), base - 34, 16, 4, 'wood');

  sandbox.pointer = { col: col(430), row: base - 30, inside: true };
  return { sandbox, steps: SHOT_STEPS.settle, brush: 9, caption: 'Dune collapse' };
}

/** 05-lava-delta: molten rock meeting a pool, steam climbing off the seam. */
export function sceneLavaDelta(seed = STAGE_SEED) {
  const sandbox = createSandbox(seed);
  const col = (x) => Math.round(x / sandbox.cell);
  const row = (y) => Math.round(y / sandbox.cell);
  const base = sandbox.floorRow - 1;

  fill(sandbox, 1, base - 3, sandbox.cols - 2, 3, 'stone');
  fill(sandbox, 1, base - 1, sandbox.cols - 2, 1, 'wood');

  // Basin walls with a channel between them, water to the left of the lava tongue.
  fill(sandbox, col(360), base - 34, 8, 30, 'stone');
  fill(sandbox, col(360), base - 34, 90, 6, 'stone');
  fill(sandbox, col(900), base - 40, 9, 36, 'stone');
  fill(sandbox, col(760), base - 40, 149, 7, 'stone');
  fill(sandbox, col(380), base - 20, 250, 16, 'water', 0.04);
  fill(sandbox, col(300), base - 12, 70, 9, 'water', 0.04);

  // Lava pouring down the right chute.
  fill(sandbox, col(1060), base - 60, 40, 26, 'lava', 0.02);
  fill(sandbox, col(1030), base - 36, 60, 16, 'lava', 0.02);
  fill(sandbox, col(980), base - 22, 110, 12, 'lava', 0.02);
  fill(sandbox, col(880), base - 12, 140, 12, 'lava', 0.02);
  fill(sandbox, col(700), base - 4, 260, 4, 'lava', 0.05);

  // Timber pier the lava is chewing, and glowing pockets of fire.
  fill(sandbox, col(800), base - 40, 6, 26, 'wood');
  fill(sandbox, col(980), base - 46, 6, 26, 'wood');
  fill(sandbox, col(1090), base - 8, 6, 6, 'fire', 0.3);
  fill(sandbox, col(930), base - 6, 5, 5, 'fire', 0.3);
  fill(sandbox, col(640), base - 6, 4, 5, 'fire', 0.3);

  sandbox.pointer = { col: col(560), row: base - 26, inside: true };
  return { sandbox, steps: SHOT_STEPS.flow, brush: 9, caption: 'Lava delta' };
}

/** 02-blast: a stone keep and TNT stack blowing apart, planks in the air. */
export function sceneBlast(seed = STAGE_SEED) {
  const sandbox = createSandbox(seed);
  const col = (x) => Math.round(x / sandbox.cell);
  const row = (y) => Math.round(y / sandbox.cell);
  const base = sandbox.floorRow - 1;

  fill(sandbox, 1, base - 3, sandbox.cols - 2, 3, 'stone');
  fill(sandbox, 1, base - 1, sandbox.cols - 2, 1, 'sand');

  // Keep: walls, crenellations, timber gate.
  fill(sandbox, col(620), base - 56, 120, 52, 'stone', 0.05);
  for (let x = 620; x < 740; x += 14) fill(sandbox, col(x), base - 62, 8, 6, 'stone', 0);
  fill(sandbox, col(656), base - 20, 14, 16, 'wood');
  fill(sandbox, col(700), base - 40, 10, 10, 'ice', 0.1);

  // TNT stack and the blast already running on its right.
  fill(sandbox, col(790), base - 12, 22, 10, 'tnt', 0);
  fill(sandbox, col(820), base - 8, 12, 6, 'tnt', 0);

  // Scattered debris: planks and shards thrown by the first charge.
  for (const [x, y, w, h] of [[700, 300, 22, 3], [820, 250, 18, 3], [880, 300, 14, 3], [930, 210, 26, 4], [560, 320, 18, 4], [760, 180, 14, 3]]) {
    fill(sandbox, col(x), row(y), w, h, 'wood', 0.1);
  }
  fill(sandbox, col(860), base - 46, 30, 20, 'stone', 0.4);
  fill(sandbox, col(915), base - 30, 26, 14, 'stone', 0.5);

  // The charge that fires: light it and let the chain run.
  const charge = sandbox.index(col(806), base - 12);
  sandbox.write(charge, MATERIAL_INDEX.fire + 1, 30);

  sandbox.pointer = { col: col(880), row: row(320), inside: true };
  return { sandbox, steps: SHOT_STEPS.blast, brush: 9, caption: 'Blast' };
}

/** 04-tower: a stone-and-steel tower mid-fall, broken in two, rubble and fire below. */
export function sceneTower(seed = STAGE_SEED) {
  const sandbox = createSandbox(seed);
  const col = (x) => Math.round(x / sandbox.cell);
  const row = (y) => Math.round(y / sandbox.cell);
  const base = sandbox.floorRow - 1;

  fill(sandbox, 1, base - 3, sandbox.cols - 2, 3, 'stone');
  fill(sandbox, 1, base - 1, sandbox.cols - 2, 1, 'sand');

  // The stump still standing, its parapet gone, timber scaffolding clinging to it.
  fill(sandbox, col(470), base - 44, 58, 40, 'stone', 0.02);
  fill(sandbox, col(470), base - 44, 5, 40, 'wood', 0.05);
  fill(sandbox, col(523), base - 44, 5, 40, 'wood', 0.05);
  for (let level = 0; level < 4; level += 1) {
    const y = base - 10 - level * 9;
    fill(sandbox, col(482) + level, y - 3, 30 - level * 2, 2, 'steel', 0);
    fill(sandbox, col(486) + level, y - 7, 20 - level * 2, 3, 'ice', 0.12);
  }

  // The upper storeys have broken away and rolled right; the debris field below.
  const lumps = [
    [560, base - 52, 46, 20, 0.1], [588, base - 30, 34, 16, 0.25], [612, base - 72, 26, 14, 0.2],
    [640, base - 34, 40, 14, 0.35], [690, base - 20, 44, 12, 0.45], [700, base - 50, 30, 12, 0.3],
    [520, base - 6, 80, 6, 0.4], [600, base - 8, 90, 7, 0.45], [740, base - 10, 70, 8, 0.5],
    [596, base - 108, 58, 26, 0.16], [700, base - 96, 34, 16, 0.3],
  ];
  for (const [x, y, w, h, jitter] of lumps) fill(sandbox, col(x), row(y) , w, h, 'stone', jitter);

  // Thrown planks, steel girders and shards still in the air.
  for (const [x, y, w, h, key] of [
    [620, 210, 26, 3, 'wood'], [560, 260, 20, 3, 'wood'], [700, 240, 22, 3, 'wood'],
    [660, 150, 34, 2, 'steel'], [760, 180, 26, 2, 'steel'], [500, 300, 18, 3, 'wood'],
    [600, 120, 16, 4, 'stone'], [640, 300, 12, 3, 'ice'],
  ]) fill(sandbox, col(x), row(y), w, h, key, 0);

  // The fire front in the rubble and the smoke above it.
  for (const [x, y] of [[580, 4], [598, 6], [606, 3], [626, 5], [664, 3], [688, 6], [700, 12], [520, 4], [744, 5]]) {
    fireAt(sandbox, col(x), base - y);
  }

  // Dust shaken off the falling slab.
  for (const [x, y] of [[600, 56], [624, 70], [660, 62], [690, 78], [712, 58]]) {
    fill(sandbox, col(x), base - y, 7, 3, 'sand', 0.55);
  }

  sandbox.pointer = { col: col(660), row: row(210), inside: true };
  return { sandbox, steps: SHOT_STEPS.tower, brush: 9, caption: 'Tower collapse' };
}

export const SCENE_BUILDERS = {
  '01-dune-collapse': sceneDuneCollapse,
  '02-lava-delta': sceneLavaDelta,
  '03-blast': sceneBlast,
  '04-tower': sceneTower,
};

/** Build a scene by id and run its fixed ticks; returns the ready sandbox. */
export function buildScene(sceneId, seed = STAGE_SEED) {
  const builder = SCENE_BUILDERS[sceneId] ?? sceneDuneCollapse;
  const staged = builder(seed);
  for (let tick = 0; tick < staged.steps; tick += 1) staged.sandbox.step();
  return staged;
}

export { STAGE, makeRandom };
