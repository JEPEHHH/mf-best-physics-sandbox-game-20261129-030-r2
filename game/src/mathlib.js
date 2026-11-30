// Small pure helpers shared by the simulation, scenes and painter: a seeded random
// generator, clamps and hash colours. Nothing here touches the DOM.

/** mulberry32: a fixed seed replays the same scene on every render. */
export function makeRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** Hue jitter around a material's base hue, kept inside 0-359. */
export function hueOf(random, base, spread) {
  const shifted = base + (random() * 2 - 1) * spread;
  return ((shifted % 360) + 360) % 360;
}

/** Frames a held cell should stay alight: wood burns long, dry grass quick. */
export function burnFrames(random, min, max) {
  return min + Math.floor(random() * (max - min));
}

/** Seconds -> frame count at 60 Hz, rounded, floored at one frame. */
export function touchTime(seconds) {
  return Math.max(1, Math.round(seconds * 60));
}

/** Quick exponential easing for camera pull-in. */
export function ease(current, target, amount) {
  return current + (target - current) * amount;
}

/** Format an integer with thin separators for the HUD. */
export function thousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
