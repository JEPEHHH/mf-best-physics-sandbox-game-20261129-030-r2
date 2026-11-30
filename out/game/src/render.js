// Canvas drawing, camera, UI panels, and screenshot staging.

import { Vec2, Mat22, Transform, Geometry } from './math.js';
import { PhysicsWorld, Body, BODY_DYNAMIC, BODY_STATIC, SHAPE_CIRCLE, SHAPE_BOX, SHAPE_POLYGON, DistanceJoint } from './physics.js';
import {
  FIELD, PALETTE, FONT, FONT_MONO, TOOLBOX, PANEL, HELP_LINES,
  TOOL_SELECT, TOOL_BOX, TOOL_CIRCLE, TOOL_POLYGON, TOOL_JOINT, TOOL_DELETE,
  ZOOM_MIN, ZOOM_MAX,
} from './config.js';

/** Screen identifiers. */
export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

/** Cached label builder. */
function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

/** Tool icons (SVG paths). */
const TOOL_ICONS = {
  [TOOL_SELECT]: 'M16 3l5 5-8 8H5V5h11zM8 11h8v8H8z',
  [TOOL_BOX]: 'M4 4h16v16H4z',
  [TOOL_CIRCLE]: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  [TOOL_POLYGON]: 'M12 2L2 7l1 5h20l1-5L12 2z',
  [TOOL_JOINT]: 'M12 3v7m0 2v7M7 10h10M7 14h10',
  [TOOL_DELETE]: 'M6 6l12 12M18 6L6 18',
};

/** Draw a tool icon. */
function drawToolIcon(ctx, tool, x, y, size, color) {
  const path = TOOL_ICONS[tool];
  if (!path) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const commands = path.split(/([MmLlHhVvCcSsQqTtAaZz])/).filter(c => c);
  let isFirst = true;
  let i = 0;
  while (i < commands.length) {
    const cmd = commands[i];
    if (/^[MmLlHhVvCcSsQqTtAaZz]$/.test(cmd)) {
      if (cmd === 'Z' || cmd === 'z') {
        ctx.closePath();
      } else {
        const args = commands[++i].split(/[\s,]+/).filter(a => a).map(Number);
        if (cmd === 'M' || cmd === 'm') { ctx.moveTo(args[0], args[1]); isFirst = false; }
        else if (cmd === 'L' || cmd === 'l') { ctx.lineTo(args[0], args[1]); }
        else if (cmd === 'H' || cmd === 'h') { ctx.lineTo(args[0], ctx._lastY || 0); }
        else if (cmd === 'V' || cmd === 'v') { ctx.lineTo(ctx._lastX || 0, args[0]); }
        if (args.length >= 2) { ctx._lastX = args[args.length - 2]; ctx._lastY = args[args.length - 1]; }
      }
    }
    i += 1;
  }
  ctx.stroke();
  ctx.restore();
}

/** Draw a polygon from vertices. */
function drawPolygon(ctx, vertices, fill, stroke, lineWidth = 2) {
  if (!vertices || vertices.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  for (let i = 1; i < vertices.length; i++) ctx.lineTo(vertices[i].x, vertices[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

/** Create renderer. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const bodyLabel = cachedLabel('Body ');
  const jointLabel = cachedLabel('Joint ');
  const fpsLabel = cachedLabel('FPS: ');
  const bodyCountLabel = cachedLabel('Bodies: ');
  const jointCountLabel = cachedLabel('Joints: ');

  function text(str, x, y, size, color, align = 'left', baseline = 'top') {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    ctx.font = fonts.get(size);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(str, x, y);
  }

  function textMono(str, x, y, size, color, align = 'left') {
    if (!fonts.has('mono' + size)) fonts.set('mono' + size, `${size}px ${FONT_MONO}`);
    ctx.font = fonts.get('mono' + size);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillText(str, x, y);
  }

  /** Resize canvas to fill window. */
  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
  }

  /** Compute view transform. */
  function computeView(camera) {
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.width;
    const height = canvas.height;
    const scale = Math.min(width / FIELD.width, height / FIELD.height) * camera.zoom;
    view.scale = scale;
    view.x = (width - FIELD.width * scale) / 2 - (camera.x - FIELD.width / 2) * scale;
    view.y = (height - FIELD.height * scale) / 2 - (camera.y - FIELD.height / 2) * scale;
  }

  /** Apply view transform to context. */
  function applyView() {
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
  }

  /** Reset to screen space. */
  function resetTransform() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Draw background grid. */
  function drawGrid(camera) {
    const major = 100, minor = 20;
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1 / view.scale;

    // Minor grid
    for (let x = 0; x <= FIELD.width; x += minor) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FIELD.height);
      ctx.stroke();
    }
    for (let y = 0; y <= FIELD.height; y += minor) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(FIELD.width, y);
      ctx.stroke();
    }

    // Major grid
    ctx.strokeStyle = PALETTE.gridMajor;
    ctx.lineWidth = 1.5 / view.scale;
    for (let x = 0; x <= FIELD.width; x += major) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FIELD.height);
      ctx.stroke();
    }
    for (let y = 0; y <= FIELD.height; y += major) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(FIELD.width, y);
      ctx.stroke();
    }

    // Ground line
    ctx.strokeStyle = PALETTE.groundLine;
    ctx.lineWidth = 2 / view.scale;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY);
    ctx.lineTo(FIELD.width, FIELD.groundY);
    ctx.stroke();
  }

  /** Draw a physics body. */
  function drawBody(body, isSelected = false, isHovered = false) {
    const xf = new Transform();
    xf.p.set(body.position.x, body.position.y);
    xf.q.setAngle(body.angle);

    const fill = isSelected ? PALETTE.bodyFillActive : (isHovered ? PALETTE.bodyFillActive : PALETTE.bodyFill);
    const stroke = isSelected ? PALETTE.bodyStrokeActive : (isHovered ? PALETTE.bodyStrokeActive : PALETTE.bodyStroke);

    ctx.save();
    applyView();

    switch (body.shapeType) {
      case SHAPE_CIRCLE: {
        const center = xf.mulVec(new Vec2(0, 0));
        ctx.beginPath();
        ctx.arc(center.x, center.y, body.radius, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2 / view.scale;
        ctx.stroke();
        // Rotation indicator
        const marker = xf.mulVec(new Vec2(body.radius * 0.7, 0));
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(marker.x, marker.y);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2 / view.scale;
        ctx.stroke();
        break;
      }
      case SHAPE_BOX: {
        const hw = body.halfWidth, hh = body.halfHeight;
        const verts = [
          new Vec2(-hw, -hh), new Vec2(hw, -hh),
          new Vec2(hw, hh), new Vec2(-hw, hh),
        ].map(v => xf.mulVec(v));
        drawPolygon(ctx, verts, fill, stroke, 2 / view.scale);
        break;
      }
      case SHAPE_POLYGON: {
        const verts = body.vertices.map(v => xf.mulVec(v));
        drawPolygon(ctx, verts, fill, stroke, 2 / view.scale);
        break;
      }
    }

    ctx.restore();
  }

  /** Draw a distance joint. */
  function drawJoint(joint) {
    const a = joint.bodyA, b = joint.bodyB;
    const p1 = a.getWorldPoint(joint.localAnchorA);
    const p2 = b.getWorldPoint(joint.localAnchorB);

    ctx.save();
    applyView();

    // Joint line
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = PALETTE.jointColor;
    ctx.lineWidth = 2 / view.scale;
    ctx.setLineDash([10 / view.scale, 5 / view.scale]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Anchors
    ctx.fillStyle = PALETTE.jointAnchor;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 4 / view.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p2.x, p2.y, 4 / view.scale, 0, Math.PI * 2);
    ctx.fill();

    // Length label
    const mid = new Vec2((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
    const len = p1.dist(p2).toFixed(1);
    ctx.fillStyle = PALETTE.textMuted;
    text(len, mid.x, mid.y - 16 / view.scale, 12 / view.scale, PALETTE.textMuted, 'center');

    ctx.restore();
  }

  /** Draw toolbox. */
  function drawToolbox(currentTool, camera) {
    resetTransform();
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.width;
    const height = canvas.height;
    const boxW = TOOLBOX.width * ratio;
    const itemH = TOOLBOX.item * ratio;
    const padding = TOOLBOX.padding * ratio;
    const x = padding;
    const y = (height - 6 * itemH - 5 * padding) / 2;

    // Background
    ctx.fillStyle = PALETTE.toolboxBg;
    ctx.fillRect(x - padding, y - padding, boxW + 2 * padding, 6 * itemH + 7 * padding);

    const tools = [TOOL_SELECT, TOOL_BOX, TOOL_CIRCLE, TOOL_POLYGON, TOOL_JOINT, TOOL_DELETE];
    const labels = ['Select (1)', 'Box (2)', 'Circle (3)', 'Polygon (4)', 'Joint (5)', 'Delete (6)'];

    for (let i = 0; i < tools.length; i++) {
      const tool = tools[i];
      const iy = y + i * (itemH + padding);
      const active = tool === currentTool;

      // Item background
      ctx.fillStyle = active ? PALETTE.toolboxBorder : 'transparent';
      ctx.fillRect(x, iy, boxW, itemH);

      // Icon
      const iconColor = active ? PALETTE.toolIconActive : PALETTE.toolIcon;
      drawToolIcon(ctx, tool, x + boxW / 2, iy + itemH / 2, 24 * ratio, iconColor);

      // Label (small, right side)
      ctx.fillStyle = active ? PALETTE.text : PALETTE.textMuted;
      textMono(labels[i], x + boxW + padding * 2, iy + (itemH - 14 * ratio) / 2, 12 * ratio, active ? PALETTE.text : PALETTE.textMuted, 'left');
    }

    // Border
    ctx.strokeStyle = PALETTE.toolboxBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - padding + 0.5, y - padding + 0.5, boxW + 2 * padding - 1, 6 * itemH + 7 * padding - 1);
  }

  /** Draw help panel. */
  function drawHelpPanel(camera) {
    resetTransform();
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.width;
    const height = canvas.height;
    const panelW = PANEL.width * ratio;
    const lineH = PANEL.line * ratio;
    const padding = PANEL.padding * ratio;
    const x = width - panelW - padding;
    const y = padding;

    ctx.fillStyle = PALETTE.panelBg;
    ctx.fillRect(x, y, panelW, HELP_LINES.length * lineH + 2 * padding);

    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, panelW - 1, HELP_LINES.length * lineH + 2 * padding - 1);

    for (let i = 0; i < HELP_LINES.length; i++) {
      const color = i < 2 ? PALETTE.text : (i === 2 ? PALETTE.textMuted : PALETTE.textDim);
      textMono(HELP_LINES[i], x + padding, y + padding + i * lineH, 13 * ratio, color, 'left');
    }
  }

  /** Draw title screen. */
  function drawTitleScreen(best) {
    resetTransform();
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.width;
    const height = canvas.height;
    const cx = width / 2;
    const cy = height / 2;

    // Overlay
    ctx.fillStyle = PALETTE.overlayBg;
    ctx.fillRect(0, 0, width, height);

    // Title
    ctx.fillStyle = PALETTE.text;
    text('Physics Sandbox', cx, cy - 120 * ratio, 56 * ratio, PALETTE.text, 'center');

    // Subtitle
    textMono('Build • Connect • Destroy', cx, cy - 50 * ratio, 20 * ratio, PALETTE.textMuted, 'center');

    // Best score / body count
    if (best > 0) {
      textMono(`Best structure: ${best} bodies`, cx, cy + 10 * ratio, 16 * ratio, PALETTE.textDim, 'center');
    }

    // Prompt
    text('Press Space or click to start', cx, cy + 80 * ratio, 20 * ratio, PALETTE.toolIconHot, 'center');
  }

  /** Draw paused overlay. */
  function drawPaused() {
    resetTransform();
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.width;
    const height = canvas.height;
    const cx = width / 2;
    const cy = height / 2;

    ctx.fillStyle = PALETTE.overlayBg;
    ctx.fillRect(0, 0, width, height);

    text('Paused', cx, cy - 20 * ratio, 48 * ratio, PALETTE.text, 'center');
    text('Press Space to resume', cx, cy + 40 * ratio, 20 * ratio, PALETTE.textMuted, 'center');
  }

  /** Draw box preview. */
  function drawBoxPreview(preview, camera) {
    if (!preview || preview.w < 5 || preview.h < 5) return;
    ctx.save();
    applyView();
    ctx.strokeStyle = PALETTE.toolIconHot;
    ctx.lineWidth = 2 / view.scale;
    ctx.setLineDash([8 / view.scale, 4 / view.scale]);
    ctx.strokeRect(preview.x, preview.y, preview.w, preview.h);
    ctx.setLineDash([]);
    ctx.restore();
  }

  /** Draw circle preview. */
  function drawCirclePreview(preview, camera) {
    if (!preview || preview.r < 5) return;
    ctx.save();
    applyView();
    ctx.strokeStyle = PALETTE.toolIconHot;
    ctx.lineWidth = 2 / view.scale;
    ctx.setLineDash([8 / view.scale, 4 / view.scale]);
    ctx.beginPath();
    ctx.arc(preview.x, preview.y, preview.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /** Draw joint preview. */
  function drawJointPreview(anchorA, mouseWorld, camera) {
    if (!anchorA) return;
    ctx.save();
    applyView();
    ctx.strokeStyle = PALETTE.jointColor;
    ctx.lineWidth = 2 / view.scale;
    ctx.setLineDash([8 / view.scale, 4 / view.scale]);
    ctx.beginPath();
    ctx.moveTo(anchorA.x, anchorA.y);
    ctx.lineTo(mouseWorld.x, mouseWorld.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Anchor A
    ctx.fillStyle = PALETTE.jointAnchor;
    ctx.beginPath();
    ctx.arc(anchorA.x, anchorA.y, 6 / view.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Draw HUD stats. */
  function drawHUD(world, fps) {
    resetTransform();
    const ratio = window.devicePixelRatio || 1;
    const padding = 16 * ratio;
    const x = padding;
    const y = padding;

    textMono(fpsLabel(fps), x, y, 14 * ratio, PALETTE.text);
    textMono(bodyCountLabel(world.getBodies().length), x, y + 20 * ratio, 14 * ratio, PALETTE.text);
    textMono(jointCountLabel(world.getJoints().length), x, y + 40 * ratio, 14 * ratio, PALETTE.text);
  }

  /** Main draw function. */
  function draw(world, input, screen, best = 0, fps = 60) {
    const camera = input.getCamera();

    // Clear
    resetTransform();
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Compute view
    computeView(camera);

    // Draw world
    applyView();
    drawGrid(camera);

    // Draw joints first (behind bodies)
    for (const joint of world.getJoints()) drawJoint(joint);

    // Draw bodies
    const hoverBody = input.isDragging() ? input.getMouseWorld() ? null : null : null;
    const mouseWorld = input.getMouseWorld();
    const hoverBodyAtMouse = mouseWorld ? world.getBodyAt(mouseWorld) : null;

    for (const body of world.getBodies()) {
      const selected = body === hoverBodyAtMouse || (input.isDragging() && body === world.physics.bodies.find(b => b === body));
      drawBody(body, false, body === hoverBodyAtMouse);
    }

    // Restore screen space
    resetTransform();

    // Draw previews
    if (screen === SCREEN_PLAY) {
      drawBoxPreview(input.getBoxPreview(), camera);
      drawCirclePreview(input.getCirclePreview(), camera);
      if (input.isJointPending()) {
        drawJointPreview(input.getJointAnchorA(), mouseWorld, camera);
      }
    }

    // UI
    drawToolbox(input.getTool(), camera);
    drawHelpPanel(camera);
    drawHUD(world, fps);

    // Screen overlays
    if (screen === SCREEN_TITLE) drawTitleScreen(best);
    else if (screen === SCREEN_PAUSED) drawPaused();
  }

  /** Stage a screenshot scene. */
  function stageShot(name, world, random) {
    // This is called from main.js with a seeded random for reproducibility
    // The actual staging logic is in main.js
  }

  resize();
  window.addEventListener('resize', resize);

  return { draw, resize, computeView, applyView, resetTransform, stageShot };
}