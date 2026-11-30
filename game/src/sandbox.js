// The sandbox itself: a cell grid where every grain obeys its own material rule.
// Sand slumps and holds a slope, water finds level and floats a floating body, stone,
// wood, steel and ice hold their place, lava boils the water it meets into steam and sets
// wood alight, TNT lights its neighbours off in a chain. Two buffers are swapped per
// substep, so no cell is read after it has moved this tick.
//
// A cell holds `material + 1` (0 is air); the material table is config.js's MATERIALS.
// Solids are the exception to motion: they keep their cell and are only thrown by blasts
// and by the grain fall that lands on them, so a wall of stone still holds under sand.

import {
  STAGE, GRID_CELL, MAX_CELLS, MAX_SPARKS, BRUSH,
  MATERIALS, PHYSICS, BLAST, STAGE_SEED,
} from './config.js';
import { makeRandom, clamp, hueOf, burnFrames } from './mathlib.js';

const FIRE = MATERIALS.findIndex((entry) => entry.key === 'fire') + 1;
const TNT = MATERIALS.findIndex((entry) => entry.key === 'tnt') + 1;
const LAVA = MATERIALS.findIndex((entry) => entry.key === 'lava') + 1;
const WATER = MATERIALS.findIndex((entry) => entry.key === 'water') + 1;
const SAND = MATERIALS.findIndex((entry) => entry.key === 'sand') + 1;
const STEAM_HUE = 196;

/** Every cell keeps a hue, a lightness and a life counter; these are per-material fills. */
function paintFor(material) {
  return {
    fill: `hsl(${material.hue} ${material.sat}% ${material.light}%)`,
    grain: material.grain ?? null,
    burning: Boolean(material.burning),
  };
}

export class Sandbox {
  constructor(options = {}) {
    this.cell = GRID_CELL;
    this.cols = Math.ceil(STAGE.width / GRID_CELL) + 2;
    this.rows = Math.ceil(STAGE.height / GRID_CELL) + 2;
    this.size = this.cols * this.rows;
    this.floorRow = Math.floor(STAGE.floorY / GRID_CELL);
    this.cells = new Uint8Array(this.size);
    this.next = new Uint8Array(this.size);
    this.life = new Uint16Array(this.size);
    this.hue = new Uint16Array(this.size);
    this.shade = new Uint8Array(this.size);
    this.frameNo = 0;
    this.random = makeRandom(options.seed ?? STAGE_SEED);
    this.sparks = [];
    this.bursts = [];
    this.shake = 0;
    this.paint = MATERIALS.map((material) => paintFor(material));
    this.counts = new Uint32Array(MATERIALS.length + 1);
    this.total = 0;
    this.pointer = { col: 0, row: 0, held: false, moved: false };
    this.buildWalls();
  }

  /** Row-major grid with one air border column on each side. */
  index(col, row) { return row * this.cols + col; }
  colOf(cell) { return cell % this.cols; }
  rowOf(cell) { return (cell - (cell % this.cols)) / this.cols; }
  material(cell) { return MATERIALS[this.cells[cell] - 1]; }
  isSolid(id) { return id > 0 && MATERIALS[id - 1].kind === 'solid'; }

  buildWalls() {
    const stone = MATERIALS.findIndex((entry) => entry.key === 'stone') + 1;
    for (let row = this.floorRow; row < this.rows - 1; row += 1) {
      for (let col = 1; col <= this.cols - 2; col += 1) {
        const cell = this.index(col, row);
        this.cells[cell] = stone;
        this.hue[cell] = MATERIALS[stone - 1].hue;
        this.shade[cell] = 30 + (row % 3) * 4;
      }
    }
    for (let row = 1; row < this.rows - 1; row += 1) {
      this.cells[this.index(0, row)] = stone;
      this.cells[this.index(this.cols - 1, row)] = stone;
    }
  }

  /** Wipe every grain, keep the walls. */
  clear() {
    this.cells.fill(0);
    this.life.fill(0);
    this.sparks.length = 0;
    this.bursts.length = 0;
    this.buildWalls();
    this.recount();
  }

  recount() {
    this.counts.fill(0);
    this.total = 0;
    for (let cell = 0; cell < this.size; cell += 1) {
      const id = this.cells[cell];
      if (id) { this.counts[id] += 1; this.total += 1; }
    }
  }

  /** Write one cell of a material, with its jittered hue and shade. */
  write(cell, id, life) {
    const material = MATERIALS[id - 1];
    if (!material) return;
    this.cells[cell] = id;
    const roll = this.random();
    this.hue[cell] = hueOf(this.random, material.hue, material.hueSpread);
    this.shade[cell] = Math.max(10, material.light - material.lightSpread * 0.5 + Math.floor(roll * material.lightSpread * 2.2));
    this.life[cell] = life ?? 0;
  }

  /** Round dab. Solids cut through anything; grains and fluids only fill air they can take. */
  dab(col, row, radius, id) {
    const material = MATERIALS[id - 1];
    if (!material) return 0;
    const solid = material.kind === 'solid';
    const r2 = radius * radius;
    let placed = 0;
    for (let dy = -radius; dy <= radius; dy += 1) {
      const rowAt = row + dy;
      if (rowAt < 1 || rowAt >= this.rows - 1) continue;
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (dx * dx + dy * dy > r2) continue;
        const colAt = col + dx;
        if (colAt < 1 || colAt >= this.cols - 1) continue;
        const cell = this.index(colAt, rowAt);
        const here = this.cells[cell];
        if (here !== 0) {
          if (!solid) {
            if (here === SAND) continue;
            if (MATERIALS[here - 1].kind !== 'liquid') continue;
          }
        } else if (this.total >= MAX_CELLS) {
          continue;
        }
        if (material.kind !== 'solid' && this.random() > 1 - material.flux) continue;
        this.write(cell, id, material.key === 'fire' ? burnFrames(this.random, PHYSICS.flameLife[0], PHYSICS.flameLife[1]) : 0);
        placed += 1;
      }
    }
    return placed;
  }

  /** Stroke along a drag, so a fast pointer leaves a whole line. */
  stroke(fromCol, fromRow, toCol, toRow, radius, id) {
    const span = Math.hypot(toCol - fromCol, toRow - fromRow);
    const steps = Math.max(1, Math.ceil(span / Math.max(1, radius * 0.7)));
    let placed = 0;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      placed += this.dab(Math.round(fromCol + (toCol - fromCol) * t), Math.round(fromRow + (toRow - fromRow) * t), radius, id);
    }
    return placed;
  }

  erase(col, row, radius) {
    const r2 = radius * radius;
    let removed = 0;
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (dx * dx + dy * dy > r2) continue;
        const cell = this.index(clamp(col + dx, 1, this.cols - 2), clamp(row + dy, 1, this.rows - 2));
        if (this.cells[cell]) { this.cells[cell] = 0; removed += 1; }
      }
    }
    return removed;
  }

  /** Light a cell and its neighbours; TNT in reach detonates. */
  ignite(col, row, radius = 2) {
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (dx * dx + dy * dy > r2) continue;
        const cell = this.index(clamp(col + dx, 1, this.cols - 2), clamp(row + dy, 1, this.rows - 2));
        const id = this.cells[cell];
        if (id === 0 || id === FIRE) continue;
        if (id === TNT) { this.detonate(cell, 0); return 1; }
        this.write(cell, FIRE, burnFrames(this.random, PHYSICS.flameLife[0], PHYSICS.flameLife[1]));
      }
    }
    return 1;
  }

  /** Fire core, pressure ring that throws grains out and chips solids, then shards and flash. */
  detonate(cell, depth) {
    const col = this.colOf(cell);
    const row = this.rowOf(cell);
    const radius = BLAST.radius;
    const chain = depth < BLAST.chainDepth;
    this.cells[cell] = 0;
    for (let dy = -radius; dy <= radius; dy += 1) {
      const rowAt = row + dy;
      if (rowAt < 1 || rowAt >= this.rows - 1) continue;
      for (let dx = -radius; dx <= radius; dx += 1) {
        const colAt = col + dx;
        if (colAt < 1 || colAt >= this.cols - 1) continue;
        const reach = Math.hypot(dx, dy);
        if (reach > radius) continue;
        const target = this.index(colAt, rowAt);
        const id = this.cells[target];
        const power = 1 - reach / radius;
        if (reach < radius * BLAST.crater) {
          this.write(target, this.random() < 0.22 ? SAND : FIRE, burnFrames(this.random, 14, 40));
        } else if (id === TNT && chain) {
          this.cells[target] = 0;
          this.detonate(target, depth + 1);
        } else if (id !== 0) {
          const material = MATERIALS[id - 1];
          if (material.kind === 'solid') {
            if (this.random() < power * 0.55) this.cells[target] = 0;
          } else {
            const fling = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0;
            const spin = 1 + Math.floor(this.random() * 3);
            const landing = this.index(clamp(colAt + fling * spin, 1, this.cols - 2), clamp(rowAt + (dy < 0 ? dy : -1), 1, this.rows - 2));
            if (this.cells[landing] === 0) { this.cells[landing] = id; this.cells[target] = 0; }
          }
        }
        if (this.sparks.length < MAX_SPARKS && this.random() < power * 0.55) this.throwSpark(colAt, rowAt, power);
      }
    }
    this.bursts.push({ col, row, radius, power: 1 });
    this.shake = Math.max(this.shake, BLAST.shake * (1 - depth * 0.22));
  }

  throwSpark(col, row, power) {
    const angle = this.random() * Math.PI * 2;
    const speed = (0.8 + this.random() * 3.6 * power) * this.cell * 0.6;
    this.sparks.push({
      x: (col + this.random()) * this.cell,
      y: (row + this.random()) * this.cell,
      vx: Math.cos(angle) * speed,
      vy: (Math.sin(angle) * speed) - PHYSICS.sparkRise * this.cell,
      left: burnFrames(this.random, 18, 52),
      warm: this.random(),
    });
  }

  /** One fixed 1/60 s tick, in substeps: a falling stream reads as a stream. */
  step() {
    this.frameNo += 1;
    for (let pass = 0; pass < 5; pass += 1) {
      this.next.set(this.cells);
      for (let row = this.rows - 2; row >= 1; row -= 1) this.scanRow(row, pass % 2 === 1);
      this.cells.set(this.next);
    }
    this.advanceSparks();
    this.advanceHeat();
    this.advanceBursts();
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.8);
  }

  /** One row, swept from a side that flips with the tick and row. */
  scanRow(row, odd) {
    const flip = (this.frameNo + row) % 2 === 0;
    const start = flip ? this.cols - 2 : 1;
    const stop = flip ? 0 : this.cols - 1;
    const dir = flip ? -1 : 1;
    for (let col = start; col !== stop; col += dir) {
      const cell = this.index(col, row);
      const id = this.cells[cell];
      if (id === 0) continue;
      const material = MATERIALS[id - 1];
      if (material.kind === 'solid') this.solidStep(cell, col, row, id, material);
      else if (material.kind === 'granule') this.granuleStep(cell, col, row, id, material);
      else this.liquidStep(cell, col, row, material);
    }
  }

  /** A cell moved: whatever leaves the buffer's copy is written by the caller. */

  swap(a, b) {
    const id = this.cells[a];
    this.cells[a] = this.cells[b];
    this.cells[b] = id;
    const life = this.life[a];
    this.life[a] = this.life[b];
    this.life[b] = life;
    const hue = this.hue[a];
    this.hue[a] = this.hue[b];
    this.hue[b] = hue;
    const shade = this.shade[a];
    this.shade[a] = this.shade[b];
    this.shade[b] = shade;
  }

  /** Grains fall, then slip to a free side; sand swaps down through water. */
  granuleStep(cell, col, row, id, material) {
    const under = this.index(col, row - 1);
    const underId = this.cells[under];
    if (underId === 0) { this.swap(cell, under); return; }
    if (underId === WATER && material.key === 'sand' && this.random() < 0.6) { this.swap(cell, under); return; }
    const lean = this.random() < 0.5 ? -1 : 1;
    for (const dir of [lean, -lean]) {
      const diag = this.index(col + dir, row - 1);
      if (this.cells[diag] === 0) { this.swap(cell, diag); return; }
      if (this.random() < PHYSICS.granuleSlump[0] * 0.5 && this.cells[diag] === WATER) { this.swap(cell, diag); return; }
      const side = this.index(col + dir, row);
      if (this.cells[side] === 0 && this.random() < PHYSICS.granuleSlump[0]) { this.swap(cell, side); return; }
    }
  }

  /** Liquids fall, seek a hole sideways, and let lighter grains sink past them. */
  liquidStep(cell, col, row, material) {
    const under = this.index(col, row - 1);
    const underId = this.cells[under];
    if (underId === 0) { this.swap(cell, under); return; }
    const above = this.index(col, row + 1);
    if (material.density < MATERIALS[underId - 1].density && this.random() < 0.22) { this.swap(cell, under); return; }
    if (material.density < 0.7 && this.cells[above] === 0 && this.random() < PHYSICS.floatChance) { this.swap(cell, above); return; }
    const lean = this.random() < 0.5 ? -1 : 1;
    let free = 0;
    for (let probe = 1; probe <= 4; probe += 1) {
      const beside = this.index(col + lean * probe, row);
      const id = this.cells[beside];
      if (id !== 0 && MATERIALS[id - 1].density < material.density) { this.swap(cell, beside); return; }
      if (id !== 0) break;
      free += 1;
    }
    if (free > 0 && this.random() < PHYSICS.liquidSpread[0] + free * 0.06) {
      this.swap(cell, this.index(col + lean, row));
      return;
    }
    const other = this.index(col - lean, row);
    if (this.cells[other] === 0 && this.random() < PHYSICS.liquidSpread[1]) this.swap(cell, other);
  }

  /** Solids hold still, crumble when unsupported, and TNT watches for fire. */
  solidStep(cell, col, row, id, material) {
    const jitter = this.random() < 0.5 ? -1 : 1;
    if (this.cells[this.index(col + jitter, row)] === 0 && this.cells[this.index(col, row - 1)] !== 0) {
      this.swap(cell, this.index(col + jitter, row));
      return;
    }
    if (id === TNT) this.checkFuse(cell, col, row);
  }

  checkFuse(cell, col, row) {
    const neighbours = [cell + 1, cell - 1, this.index(col, row - 1), this.index(col, row + 1)];
    for (const other of neighbours) {
      const id = this.cells[other];
      if (id === FIRE || id === LAVA) { this.detonate(cell, 0); return; }
    }
  }

  advanceSparks() {
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const spark = this.sparks[i];
      spark.vy += 0.45 * (this.cell * 0.16);
      spark.vx *= 0.985;
      spark.x += spark.vx;
      spark.y += spark.vy;
      spark.left -= 1;
      if (spark.left <= 0 || spark.y > STAGE.height) this.sparks.splice(i, 1);
    }
  }

  /** Burn down fire, boil the water a fire or lava touches, spread lava heat. */
  advanceHeat() {
    for (let cell = 0; cell < this.size; cell += 1) {
      const id = this.cells[cell];
      if (id === FIRE) {
        if (this.life[cell] > 1) this.life[cell] -= 1;
        else this.cells[cell] = 0;
        if (this.random() < 0.14) this.boilAround(cell, true);
      } else if (id === LAVA) {
        this.boilAround(cell, false);
      }
    }
    if (this.frameNo % 97 === 0) this.recount();
  }

  /** Neighbouring water answers heat: it steams and puts a returning fire out. */
  boilAround(cell, fromFire) {
    const col = this.colOf(cell);
    if (col < 1 || col > this.cols - 2) return;
    const neighbours = [cell - 1, cell + 1, cell - this.cols, cell + this.cols];
    for (const other of neighbours) {
      const id = this.cells[other];
      if (id === 0) continue;
      if (id === WATER) {
        if (this.random() < 0.1) this.cells[other] = 0;
        else if (fromFire && this.random() < PHYSICS.fuseChance) this.cells[cell] = 0;
        continue;
      }
      if (fromFire) continue;
      const material = MATERIALS[id - 1];
      if (material.kind === 'solid' || material.burning) continue;
      if (this.random() < (material.key === 'wood' ? PHYSICS.igniteChance * 0.4 : PHYSICS.fuseChance)) {
        this.write(other, FIRE, burnFrames(this.random, 12, 30));
      }
    }
  }

  advanceBursts() {
    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      this.bursts[i].power -= 0.055;
      if (this.bursts[i].power <= 0) this.bursts.splice(i, 1);
    }
  }

  /** Material under a grid point (0 for air, -1 for outside). */
  idAt(col, row) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return -1;
    return this.cells[this.index(col, row)];
  }

  /** Counts for the readout. */
  census() {
    let busiest = 0;
    let busiestCount = 0;
    for (let id = 1; id < this.counts.length; id += 1) {
      if (this.counts[id] > busiestCount) { busiestCount = this.counts[id]; busiest = id; }
    }
    return { total: this.total, busiest, busiestCount };
  }
}

/** Brush size helpers used by the tools. */
export const brushLimits = BRUSH;

export function createSandbox(seed) { return new Sandbox({ seed }); }

export const cellIds = { FIRE, TNT, LAVA, WATER, SAND, STEAM_HUE };
