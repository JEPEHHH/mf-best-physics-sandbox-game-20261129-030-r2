// HUD over the canvas: material palette with live counts, tool row, brush readout,
// FPS and the active material name. Plain DOM, rebuilt once, updated per tick.

import { MATERIALS, BRUSH } from './config.js';
import { TOOLS } from './controls.js';
import { thousands, clamp } from './mathlib.js';

export function buildHud(root, bus, controls) {
  const palette = document.getElementById('palette');
  const rail = document.getElementById('rail');
  const fpsOut = document.getElementById('fps');
  const grainOut = document.getElementById('grains');
  const activeOut = document.getElementById('active');
  const brushOut = document.getElementById('brush');
  const tiles = [];

  const stageName = document.getElementById('stage-name');
  if (stageName) stageName.textContent = 'Grainfall';

  MATERIALS.forEach((material, index) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.dataset.material = material.key;
    tile.style.setProperty('--swatch', material.tint);
    tile.setAttribute('aria-label', `${material.name} (key ${index + 1})`);
    tile.title = `${material.name} · ${index + 1}`;
    tile.innerHTML = `<span class="dot"></span><span class="name">${material.name}</span><span class="count">0</span><span class="key">${index + 1}</span>`;
    tile.addEventListener('click', () => controls.pickMaterial(index));
    palette.appendChild(tile);
    tiles.push(tile);
  });

  const toolButtons = [
    { id: TOOLS.BRUSH, label: 'Brush', key: 'B' },
    { id: TOOLS.IGNITE, label: 'Ignite', key: 'F' },
    { id: TOOLS.ERASE, label: 'Erase', key: 'E' },
  ];
  const toolTiles = toolButtons.map((entry) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.dataset.tool = entry.id;
    button.innerHTML = `<span class="label">${entry.label}</span><span class="key">${entry.key}</span>`;
    button.addEventListener('click', () => controls.setTool(entry.id));
    rail.appendChild(button);
    return button;
  });

  const sizeUp = document.getElementById('size-up');
  const sizeDown = document.getElementById('size-down');
  if (sizeUp) sizeUp.addEventListener('click', () => controls.setRadius(controls.radius + 1));
  if (sizeDown) sizeDown.addEventListener('click', () => controls.setRadius(controls.radius - 1));

  function mark() {
    const active = controls.activeTile();
    tiles.forEach((tile, index) => tile.classList.toggle('on', index === active));
    toolTiles.forEach((button) => button.classList.toggle('on', button.dataset.tool === controls.tool));
    activeOut.textContent = controls.describe().label;
    activeOut.style.color = active >= 0 ? MATERIALS[active].tint : 'var(--ink)';
    brushOut.textContent = `brush ${controls.radius}`;
    root.dataset.tool = controls.tool;
  }

  bus.on('tool', mark);
  bus.on('radius', mark);

  return {
    mark,
    /** Per-frame numbers: fps, grain totals and the material palette counts. */
    numbers(fps, census, counts) {
      fpsOut.textContent = String(clamp(Math.round(fps), 0, 999));
      grainOut.textContent = thousands(census.total);
      tiles.forEach((tile, index) => {
        const value = counts[index + 1] ?? 0;
        tile.querySelector('.count').textContent = value > 999 ? `${Math.round(value / 1000)}k` : String(value);
        tile.classList.toggle('rich', value > 0);
      });
    },
    brushHint() { return BRUSH.max; },
  };
}
