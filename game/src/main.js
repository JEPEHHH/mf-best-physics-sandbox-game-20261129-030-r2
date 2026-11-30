// Boot, the frame loop and the screenshot staging. A scene URL (?scene=blast&seed=N)
// paints a fixed staged frame instead of running the loop and flips window.__shotReady.
// Play: digits pick a material, f ignites, e erases, [ and ] size the brush,
// space pauses, r replays the scene, Backspace wipes the sandbox.

import { STAGE, STAGE_SEED, TICK, SCENES } from './config.js';
import { createSandbox } from './sandbox.js';
import { createPainter } from './painter.js';
import { Controls, TOOLS } from './controls.js';
import { buildHud } from './hud.js';
import { buildScene } from './scenes.js';
import { clamp } from './mathlib.js';

const canvas = document.getElementById('canvas');
const root = document.getElementById('hud');
const params = new URLSearchParams(location.search);
const sceneParam = params.get('scene');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : STAGE_SEED;

const listeners = new Map();
const bus = {
  on(name, handler) {
    if (!listeners.has(name)) listeners.set(name, []);
    listeners.get(name).push(handler);
  },
  emit(name, value) {
    for (const handler of listeners.get(name) ?? []) handler(value);
  },
};

/** ?nohud=1 hides the panels, leaving only the stage. */
const quiet = params.get('nohud') === '1';
if (quiet) root.style.display = 'none';

const sandbox = createSandbox(seed);
const painter = createPainter(canvas);
const controls = new Controls(canvas, sandbox, painter, bus);
const hud = buildHud(root, bus, controls);

const state = { paused: false, fps: 60, frames: 0, sinceNumbers: 0, time: 0 };

function fit() {
  painter.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
window.addEventListener('resize', fit);

/** Copy a staged scene into the live sandbox without reallocating the grid. */
function loadScene(sceneId) {
  const staged = buildScene(sceneId, seed).sandbox;
  sandbox.cells.set(staged.cells);
  sandbox.hue.set(staged.hue);
  sandbox.shade.set(staged.shade);
  sandbox.life.set(staged.life);
  sandbox.sparks.length = 0;
  sandbox.bursts.length = 0;
  sandbox.random = staged.random;
  sandbox.recount();
  controls.pointer.col = staged.pointer.col;
  controls.pointer.row = staged.pointer.row;
  controls.pointer.x = controls.pointer.col * sandbox.cell;
  controls.pointer.y = controls.pointer.row * sandbox.cell;
  controls.pointer.inside = true;
  const label = document.getElementById('scene');
  if (label) label.textContent = sceneId.replace(/^\d+-/, '').replace(/-/g, ' ');
}

function draw() {
  painter.frame(sandbox, {
    time: state.time,
    pointer: controls.pointer,
    radius: controls.radius,
    brushing: controls.held,
    shake: sandbox.shake,
  });
  hud.mark();
}

function numbers() {
  const census = sandbox.census();
  hud.numbers(state.fps, census, sandbox.counts);
}

bus.on('toggle-pause', () => {
  state.paused = !state.paused;
  root.dataset.paused = String(state.paused);
  document.getElementById('paused').hidden = !state.paused;
});
bus.on('restart', () => loadScene(sceneParam ?? SCENES[0]));
bus.on('wipe', () => sandbox.clear());
bus.on('seen', numbers);

function loop(now) {
  requestAnimationFrame(loop);
  state.time = now;
  if (!state.paused) sandbox.step();
  state.frames += 1;
  state.sinceNumbers += TICK;
  if (state.sinceNumbers > 0.35) {
    state.fps = state.frames / state.sinceNumbers;
    state.frames = 0;
    state.sinceNumbers = 0;
    numbers();
  }
  draw();
}

fit();
controls.setRadius(7);
loadScene(sceneParam ?? SCENES[0]);
numbers();
if (sceneParam) {
  draw();
  draw();
  window.__shotReady = true;
  window.__stageGrains = sandbox.total;
} else {
  requestAnimationFrame(loop);
}
window.__maxBrush = clamp(controls.radius, 2, 20);
