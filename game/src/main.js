// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between three screens: title, play, and paused.
//
// ?seed=N fixes the random seed. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { createWorld } from './world.js';
import { createInput, ACTION_PAUSE, ACTION_RESET } from './input.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED } from './render.js';
import { Random } from './math.js';
import { FIELD, STEP, MAX_FRAME, SHOT_SEED, SHOT_START_STEPS, SHOT_PLAY_STEPS, SHOT_END_STEPS } from './config.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : SHOT_SEED;

const canvas = document.getElementById('game');
const status = document.getElementById('status');

const world = createWorld();
const renderer = createRenderer(canvas);
const input = createInput(canvas, world);

const toolbar = document.getElementById('toolbar');
if (toolbar) {
  toolbar.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tool]');
    if (!button) return;
    const tool = button.dataset.tool;
    input.setTool(tool);
    toolbar.querySelectorAll('button[data-tool]').forEach((candidate) => {
      candidate.classList.toggle('active', candidate === button);
    });
  });
}

const random = new Random(seed);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem('physics-sandbox.best') ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem('physics-sandbox.best', String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

// The staged scene for the screenshots: a small tower the player builds, launched into the air.
function stageTower(launch) {
  world.reset();
  world.spawnBox(800, 760, 40, 40);
  world.spawnBox(800, 690, 30, 30);
  world.spawnBox(800, 620, 20, 20);
  if (launch) world.getDynamicBodies().pop().linearVelocity.set(0, -500);
}

function runShot(name) {
  stageTower(name !== 'start');
  const limit = name === 'end' ? SHOT_END_STEPS : SHOT_PLAY_STEPS;
  const steps = name === 'start' ? SHOT_START_STEPS : limit;
  for (let i = 0; i < steps; i++) world.step(STEP);
  const dynamicBodies = world.getDynamicBodies().length;
  return { screen: SCREEN_PLAY, best: dynamicBodies };
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let fps = 60;
  let frameCount = 0;
  let fpsTime = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    stageTower(false);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Physics Sandbox. Build with 1-6, Space to pause.');
  }

  function endGame() {
    screen = SCREEN_TITLE;
    const count = world.getDynamicBodies().length;
    if (count > best) {
      best = count;
      saveBest(best);
    }
    announce(`Session ended. ${count} bodies. Best ${best}. Press Space to start.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESET && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
      world.reset();
      stageTower(false);
      screen = SCREEN_PLAY;
      announce('Reset. Press Space to pause.');
      return;
    }
    if (!(actions & ACTION_PAUSE)) return;
    if (screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused. Press Space to resume.');
    } else {
      const wasTitle = screen === SCREEN_TITLE;
      screen = SCREEN_PLAY;
      announce(wasTitle ? 'Physics Sandbox. Press Space or click to start.' : 'Playing.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    frameCount++;
    fpsTime += dt;
    if (fpsTime >= 1) {
      fps = Math.round(frameCount / fpsTime);
      frameCount = 0;
      fpsTime = 0;
    }

    handleActions();

    if (screen === SCREEN_TITLE) {
      world.step(STEP);
    } else if (screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP) {
        world.step(STEP);
        accumulator -= STEP;
      }
    }

    renderer.draw(world, input, screen, best, fps);
  }

  // Leaving the tab pauses a running game rather than letting physics run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Physics Sandbox. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) {
  const scene = runShot(shot);
  // Paint twice and flip the ready flag synchronously (requestAnimationFrame is
  // throttled in headless screenshots, so the gate must not depend on it).
  renderer.draw(world, input, scene.screen, scene.best, 60);
  renderer.draw(world, input, scene.screen, scene.best, 60);
  window.__shotReady = true;
} else {
  runGame();
}
