// Canvas painter: sky, stadium (floor, rail, ruler), the grain field with a glow pass
// for burning and molten cells, sparks, blast flashes, cursor and screen shake.
// The stage is drawn at its logical 1280x480 size and scaled to whatever window it has.

import { STAGE, PALETTE, GRID_CELL, MATERIALS, STAGE_SEED } from './config.js';
import { clamp } from './mathlib.js';

const BURNING = new Set(MATERIALS.map((m, i) => (m.burning ? i + 1 : 0)).filter(Boolean));
const SPECK_COUNT = 70;

export function createPainter(canvas) {
  let ctx = canvas.getContext('2d', { alpha: false });
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  const specks = [];
  const island = (() => {
    let s = STAGE_SEED ^ 0x9e37;
    return () => ((s = (s * 48271) % 2147483647) / 2147483647);
  })();
  for (let i = 0; i < SPECK_COUNT; i += 1) {
    specks.push({ x: island() * STAGE.width, y: island() * STAGE.height, s: 1 + island() * 2, a: 0.05 + island() * 0.22, v: 0.4 + island() });
  }

  /** Fit the stage into the window, letterboxed, crisp on hidpi. */
  function resize(windowWidth, windowHeight, ratio) {
    canvas.width = Math.round(windowWidth * ratio);
    canvas.height = Math.round(windowHeight * ratio);
    canvas.style.width = `${windowWidth}px`;
    canvas.style.height = `${windowHeight}px`;
    ctx = canvas.getContext('2d', { alpha: false });
    scale = Math.min(canvas.width / STAGE.width, canvas.height / STAGE.height);
    offsetX = (canvas.width - STAGE.width * scale) / 2;
    offsetY = (canvas.height - STAGE.height * scale) / 2;
  }

  /** Pointer position in stage units. */
  function toStage(px, py) {
    return { x: (px - offsetX) / scale, y: (py - offsetY) / scale };
  }

  function backdrop(time) {
    const breath = time * 0.001;
    const sky = ctx.createLinearGradient(0, 0, 0, STAGE.height);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);

    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < specks.length; i += 1) {
      const speck = specks[i];
      const drift = (time * 0.004 * speck.v) % STAGE.height;
      const y = (speck.y + drift) % STAGE.height;
      const flick = 0.62 + 0.38 * Math.sin(breath * 1.2 + i * 1.7);
      ctx.globalAlpha = speck.a * flick;
      ctx.fillRect(speck.x, y, speck.s, speck.s);
    }
    ctx.globalAlpha = 1;

    const halo = ctx.createRadialGradient(200, 60, 10, 200, 60, 420);
    halo.addColorStop(0, 'rgba(43,107,224,0.22)');
    halo.addColorStop(1, 'rgba(43,107,224,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);

    const fog = ctx.createLinearGradient(0, STAGE.height - 200, 0, STAGE.height);
    fog.addColorStop(0, 'rgba(49,64,107,0)');
    fog.addColorStop(1, 'rgba(49,64,107,0.5)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, STAGE.height - 200, STAGE.width, 200);
  }

  function stageFloor() {
    ctx.fillStyle = PALETTE.floor;
    ctx.fillRect(0, STAGE.floorY, STAGE.width, STAGE.height - STAGE.floorY);
    ctx.strokeStyle = PALETTE.ruler;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= STAGE.width; x += 32) {
      const tall = x % 128 === 0;
      ctx.moveTo(x + 0.5, STAGE.floorY);
      ctx.lineTo(x + 0.5, STAGE.floorY + (tall ? 9 : 5));
    }
    ctx.stroke();
    ctx.strokeStyle = PALETTE.floorEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, STAGE.floorY - 1);
    ctx.lineTo(STAGE.width, STAGE.floorY - 1);
    ctx.stroke();
    for (const x of [STAGE.wallX, STAGE.width - STAGE.wallX]) {
      ctx.strokeStyle = PALETTE.rail;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, STAGE.floorY);
      ctx.stroke();
    }
  }

  /** Glow pass: burning and molten cells bloom over their neighbours. */
  function glowPass(sandbox) {
    ctx.globalCompositeOperation = 'lighter';
    const cell = sandbox.cell;
    for (let row = 1; row < sandbox.rows - 1; row += 1) {
      const base = row * sandbox.cols;
      for (let col = 1; col < sandbox.cols - 1; col += 1) {
        const id = sandbox.cells[base + col];
        if (!BURNING.has(id)) continue;
        const fade = sandbox.life[base + col] > 200 ? 0.15 : 0.23;
        ctx.fillStyle = `rgba(255,150,60,${fade})`;
        ctx.beginPath();
        ctx.arc(col * cell + cell / 2, row * cell + cell / 2, cell * 1.5, 0, 6.2832);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Grain pass: one rounded square per cell, warm tint on top faces. */
  function grainPass(sandbox) {
    const cell = sandbox.cell;
    const pad = cell * 0.09;
    const span = cell - pad * 2;
    for (let row = 1; row < sandbox.rows - 1; row += 1) {
      const base = row * sandbox.cols;
      for (let col = 1; col < sandbox.cols - 1; col += 1) {
        const id = sandbox.cells[base + col];
        if (id === 0) continue;
        const material = MATERIALS[id - 1];
        const lighter = clamp(sandbox.shade[base + col], 12, 96);
        const open = sandbox.cells[base + col - sandbox.cols] === 0;
        ctx.fillStyle = `hsl(${sandbox.hue[base + col]} ${material.sat}% ${lighter}%)`;
        const x = col * cell + pad;
        const y = row * cell + pad;
        if (cell > 7) {
          ctx.beginPath();
          ctx.roundRect(x, y, span, span, cell * 0.22);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, span, span);
        }
        if (open && material.grain) {
          ctx.fillStyle = material.grain;
          ctx.globalAlpha = 0.55;
          ctx.fillRect(x, y, span, Math.max(1, span * 0.28));
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  function sparkPass(sandbox) {
    ctx.globalCompositeOperation = 'lighter';
    for (const spark of sandbox.sparks) {
      const heat = clamp(spark.left / 40, 0, 1);
      ctx.fillStyle = `hsla(${18 + spark.warm * 32} 100% ${58 + heat * 30}% / ${0.35 + heat * 0.6})`;
      const size = 2 + heat * 3;
      ctx.fillRect(spark.x, spark.y, size, size);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function burstPass(sandbox) {
    for (const burst of sandbox.bursts) {
      const t = clamp(burst.power, 0, 1);
      const x = burst.col * sandbox.cell;
      const y = burst.row * sandbox.cell;
      const ring = ctx.createRadialGradient(x, y, 2, x, y, burst.radius * sandbox.cell * (1.6 - t * 0.5));
      ring.addColorStop(0, `rgba(255,244,214,${0.5 * t + 0.12})`);
      ring.addColorStop(0.45, `rgba(255,168,72,${0.28 * t})`);
      ring.addColorStop(1, 'rgba(255,110,40,0)');
      ctx.fillStyle = ring;
      ctx.beginPath();
      ctx.arc(x, y, burst.radius * sandbox.cell * (1.6 - t * 0.5), 0, 6.2832);
      ctx.fill();
    }
  }

  function cursor(pointer, radius, brushed) {
    if (!pointer.inside) return;
    const px = pointer.x;
    const py = pointer.y;
    ctx.strokeStyle = 'rgba(231,238,252,0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, radius * GRID_CELL, 0, 6.2832);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(79,195,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(px - 9, py);
    ctx.lineTo(px + 9, py);
    ctx.moveTo(px, py - 9);
    ctx.lineTo(px, py + 9);
    ctx.stroke();
    if (brushed) {
      ctx.strokeStyle = 'rgba(255,182,72,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, radius * GRID_CELL + 3, 0, 6.2832);
      ctx.stroke();
    }
  }

  /** One frame. `view` carries time, pointer, brush radius and shake. */
  function frame(sandbox, view) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const shake = view.shake > 0 ? view.shake : 0;
    const jx = shake ? (Math.sin(view.time * 0.09) * shake) : 0;
    const jy = shake ? (Math.cos(view.time * 0.11) * shake) : 0;
    ctx.setTransform(scale, 0, 0, scale, offsetX + jx * scale, offsetY + jy * scale);
    ctx.beginPath();
    ctx.rect(0, 0, STAGE.width, STAGE.height);
    ctx.clip();
    backdrop(view.time);
    stageFloor();
    burstPass(sandbox);
    glowPass(sandbox);
    grainPass(sandbox);
    sparkPass(sandbox);
    cursor(view.pointer, view.radius, view.brushing);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  return { resize, toStage, frame, get scale() { return scale; }, get offset() { return { x: offsetX, y: offsetY }; } };
}

