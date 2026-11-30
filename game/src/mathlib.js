// Small pure helpers shared by the simulation, the scenes and the painter: a seeded
// random generator, clamps and hue jitter. Nothing here touches the DOM.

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

/** Keep a number inside a low and a high bound. */
export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** Hue jitter around a material's base hue, wrapped back inside 0-359. */
export function hueOf(random, base, spread) {
  return (((base + (random() * 2 - 1) * spread) % 360) + 360) % 360;
}

/** Frames a held cell should stay alight: a slow-burning material lasts longest. */
export function burnFrames(random, min, max) {
  return min + Math.floor(random() * (max - min));
}

/** Integer separators for HUD counts, so 14139 reads as 14 139. */
export function thousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
