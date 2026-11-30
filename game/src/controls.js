// Pointer and keyboard: turns events into tool calls on the sandbox and remembers
// what is under the cursor. Materials and the eraser are brushes; the igniter is a
// click tool; brush size is stepped with [ and ]. The HUD listens for `change`.

import { BRUSH, MATERIALS, MATERIAL_INDEX } from './config.js';
import { clamp } from './mathlib.js';

export const TOOLS = Object.freeze({
  BRUSH: 'brush',
  IGNITE: 'ignite',
  ERASE: 'erase',
});

export class Controls {
  constructor(canvas, sandbox, painter, bus) {
    this.canvas = canvas;
    this.sandbox = sandbox;
    this.painter = painter;
    this.bus = bus;
    this.tool = TOOLS.BRUSH;
    this.material = 0;
    this.radius = BRUSH.start;
    this.pointer = { x: 0, y: 0, col: 0, row: 0, inside: false };
    this.held = false;
    this.lastCol = 0;
    this.lastRow = 0;
    this.seen = 0;
    this.bind();
  }

  /** Grid coordinate of a pointer event, plus a drag stroke since the last one. */
  locate(event) {
    const local = this.painter.toStage(event.clientX, event.clientY);
    const col = Math.round(local.x / this.sandbox.cell);
    const row = Math.round(local.y / this.sandbox.cell);
    this.pointer.x = local.x;
    this.pointer.y = local.y;
    this.pointer.col = col;
    this.pointer.row = row;
    this.pointer.inside = local.x >= 0 && local.y >= 0 && local.x <= 1280 && local.y <= 480;
    return { col, row };
  }

  apply(event) {
    const { col, row } = this.locate(event);
    if (this.tool === TOOLS.ERASE) {
      this.seen += this.sandbox.erase(col, row, this.radius + 2);
      return;
    }
    if (this.tool === TOOLS.IGNITE) {
      this.sandbox.ignite(col, row, 3);
      this.seen += 1;
      return;
    }
    const material = this.material;
    if (this.held) this.seen += this.sandbox.stroke(this.lastCol, this.lastRow, col, row, this.radius, material + 1);
    else this.seen += this.sandbox.dab(col, row, this.radius, material + 1);
    this.lastCol = col;
    this.lastRow = row;
  }

  bind() {
    const on = (type, handler, options) => this.canvas.addEventListener(type, handler, options);
    on('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.canvas.setPointerCapture(event.pointerId);
      this.held = true;
      this.locate(event);
      this.lastCol = this.pointer.col;
      this.lastRow = this.pointer.row;
      this.apply(event);
      this.bus.emit('seen', this.seen);
    });
    on('pointermove', (event) => {
      if (this.held) this.apply(event);
      else this.locate(event);
    });
    const release = (event) => {
      if (!this.held) return;
      this.held = false;
      if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    };
    on('pointerup', release);
    on('pointercancel', release);
    on('pointerleave', () => { this.pointer.inside = false; });
    on('contextmenu', (event) => event.preventDefault());

    window.addEventListener('keydown', (event) => {
      if (event.repeat && event.key !== ' ') return;
      const digit = Number.parseInt(event.key, 10);
      if (Number.isInteger(digit) && digit >= 1 && digit <= MATERIALS.length) {
        this.pickMaterial(digit - 1);
        return;
      }
      switch (event.key) {
        case 'e': case 'E': this.setTool(TOOLS.ERASE); break;
        case 'f': case 'F': this.setTool(TOOLS.IGNITE); break;
        case 'b': case 'B': this.pickMaterial(this.material); break;
        case '[': this.setRadius(this.radius - 1); break;
        case ']': this.setRadius(this.radius + 1); break;
        case ' ': event.preventDefault(); this.bus.emit('toggle-pause'); break;
        case 'r': case 'R': this.bus.emit('restart'); break;
        case 'Backspace': case 'Delete': this.bus.emit('wipe'); break;
        default: break;
      }
    });
  }

  pickMaterial(index) {
    this.material = clamp(index, 0, MATERIALS.length - 1);
    this.setTool(TOOLS.BRUSH);
    this.bus.emit('tool', this.describe());
  }

  setTool(tool) {
    this.tool = tool;
    this.bus.emit('tool', this.describe());
  }

  setRadius(value) {
    this.radius = clamp(value, BRUSH.min, BRUSH.max);
    this.bus.emit('radius', this.radius);
  }

  describe() {
    if (this.tool === TOOLS.ERASE) return { tool: this.tool, material: null, label: 'Eraser' };
    if (this.tool === TOOLS.IGNITE) return { tool: this.tool, material: MATERIAL_INDEX.fire, label: 'Ignite' };
    return { tool: this.tool, material: this.material, label: MATERIALS[this.material].name };
  }

  /** Which material tile the HUD should light up, or -1. */
  activeTile() {
    return this.tool === TOOLS.BRUSH ? this.material : -1;
  }
}
