// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between three screens: title, play, and paused.
//
// ?seed=N fixes the random seed. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { createWorld } from './world.js';
import { createInput } from './input.js';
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

function runShot(name) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let i = 0; i < SHOT_START_STEPS; i++) world.step(STEP);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? SHOT_END_STEPS : SHOT_PLAY_STEPS;
  for (let i = 0; i < limit; i++) {
    world.step(STEP);
  }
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
    if (actions & 1 && (screen === SCREEN_TITLE || screen === SCREEN_PAUSED)) startGame();
    else if (actions & 1 && screen === SCREEN_OVER) startGame();
    else if (actions & 2 && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused. Press Space to resume.');
    } else if (actions & (2 | 1) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    // FPS calculation
    frameCount++;
    fpsTime += dt;
    if (fpsTime >= 1) {
      fps = frameCount;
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
  let painted = 0;
  function paint() {
    renderer.draw(world, input, scene.screen, scene.best, 60);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
} else {
  runGame();
}