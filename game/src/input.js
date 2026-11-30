// Keyboard, mouse, and tool handling. Pure input processing, no game logic.

import { Vec2 } from './math.js';
import { BODY_DYNAMIC } from './physics.js';
import {
  TOOL_SELECT, TOOL_BOX, TOOL_CIRCLE, TOOL_POLYGON, TOOL_JOINT, TOOL_DELETE,
  FIELD,
} from './config.js';

/** Tool identifiers (re-exported for convenience). */
export const TOOLS = {
  SELECT: TOOL_SELECT,
  BOX: TOOL_BOX,
  CIRCLE: TOOL_CIRCLE,
  POLYGON: TOOL_POLYGON,
  JOINT: TOOL_JOINT,
  DELETE: TOOL_DELETE,
};

/** Action bit flags. */
export const ACTION_PAUSE = 1;
export const ACTION_RESET = 2;
export const ACTION_TOOL_SELECT = 4;
export const ACTION_TOOL_BOX = 8;
export const ACTION_TOOL_CIRCLE = 16;
export const ACTION_TOOL_POLYGON = 32;
export const ACTION_TOOL_JOINT = 64;
export const ACTION_TOOL_DELETE = 128;

/** Key codes for tools. */
const TOOL_KEYS = {
  'Digit1': TOOL_SELECT,
  'Digit2': TOOL_BOX,
  'Digit3': TOOL_CIRCLE,
  'Digit4': TOOL_POLYGON,
  'Digit5': TOOL_JOINT,
  'Digit6': TOOL_DELETE,
};

/** Tool identifier to its action bit. */
const TOOL_ACTION = {
  [TOOL_SELECT]: ACTION_TOOL_SELECT,
  [TOOL_BOX]: ACTION_TOOL_BOX,
  [TOOL_CIRCLE]: ACTION_TOOL_CIRCLE,
  [TOOL_POLYGON]: ACTION_TOOL_POLYGON,
  [TOOL_JOINT]: ACTION_TOOL_JOINT,
  [TOOL_DELETE]: ACTION_TOOL_DELETE,
};

/** Create input handler. */
export function createInput(canvas, world) {
  const state = {
    // Mouse state
    mouse: new Vec2(),
    mouseWorld: new Vec2(),
    mouseDown: false,
    mouseButton: 0,
    mouseDownPos: new Vec2(),
    mouseDownWorld: new Vec2(),
    rightMouseDown: false,
    rightMouseDownPos: new Vec2(),
    cameraPanStart: new Vec2(),

    // Keyboard state
    keys: new Set(),
    actions: 0,

    // Tool state
    currentTool: TOOL_SELECT,
    dragStartBody: null,
    jointPending: false,
    jointAnchorA: null,

    // Camera
    camera: { x: FIELD.width / 2, y: FIELD.height / 2, zoom: 1 },
  };

  /** Screen to world coordinates. */
  function screenToWorld(screenX, screenY, out = new Vec2()) {
    const rect = canvas.getBoundingClientRect();
    const cx = screenX - rect.left;
    const cy = screenY - rect.top;
    const cw = canvas.width;
    const ch = canvas.height;
    const scale = Math.min(cw / FIELD.width, ch / FIELD.height) * state.camera.zoom;
    const offsetX = (cw - FIELD.width * scale) / 2;
    const offsetY = (ch - FIELD.height * scale) / 2;
    out.x = (cx - offsetX) / scale + state.camera.x - FIELD.width / 2;
    out.y = (cy - offsetY) / scale + state.camera.y - FIELD.height / 2;
    return out;
  }

  /** World to screen coordinates. */
  function worldToScreen(worldX, worldY, out = new Vec2()) {
    const rect = canvas.getBoundingClientRect();
    const cw = canvas.width;
    const ch = canvas.height;
    const scale = Math.min(cw / FIELD.width, ch / FIELD.height) * state.camera.zoom;
    const offsetX = (cw - FIELD.width * scale) / 2;
    const offsetY = (ch - FIELD.height * scale) / 2;
    out.x = (worldX - state.camera.x + FIELD.width / 2) * scale + offsetX;
    out.y = (worldY - state.camera.y + FIELD.height / 2) * scale + offsetY;
    return out;
  }

  /** Update camera to follow mouse zoom. */
  function zoomAt(screenX, screenY, factor) {
    const before = screenToWorld(screenX, screenY);
    state.camera.zoom = Math.max(0.25, Math.min(4, state.camera.zoom * factor));
    const after = screenToWorld(screenX, screenY);
    state.camera.x += before.x - after.x;
    state.camera.y += before.y - after.y;
  }

  /** Pan camera. */
  function pan(dx, dy) {
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height) * state.camera.zoom;
    state.camera.x -= dx / scale;
    state.camera.y -= dy / scale;
  }

  /** Handle mouse down. */
  function onMouseDown(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    state.mouse.set(event.clientX - rect.left, event.clientY - rect.top);
    screenToWorld(state.mouse.x, state.mouse.y, state.mouseWorld);
    state.mouseDown = true;
    state.mouseButton = event.button;
    state.mouseDownPos.set(state.mouse.x, state.mouse.y);
    state.mouseDownWorld.set(state.mouseWorld.x, state.mouseWorld.y);

    if (event.button === 2) { // Right click - pan
      state.rightMouseDown = true;
      state.rightMouseDownPos.set(state.mouse.x, state.mouse.y);
      state.cameraPanStart.set(state.camera.x, state.camera.y);
      return;
    }

    // Left click - tool action
    const body = world.getBodyAt(state.mouseWorld);

    switch (state.currentTool) {
      case TOOL_SELECT:
        if (body && body.type === BODY_DYNAMIC) { // Not static
          state.dragStartBody = body;
          world.startDrag(body, state.mouseWorld);
        }
        break;

      case TOOL_BOX:
        // Start box drag - will complete on mouse up
        state.dragStartBody = null; // Use as flag for dragging
        break;

      case TOOL_CIRCLE:
        // Start circle drag
        state.dragStartBody = null;
        break;

      case TOOL_POLYGON:
        // Spawn polygon at click
        world.spawnPolygon(state.mouseWorld.x, state.mouseWorld.y, 40);
        break;

      case TOOL_JOINT:
        if (body && body.type === BODY_DYNAMIC) {
          state.jointPending = world.startJoint(body, state.mouseWorld);
          state.jointAnchorA = state.jointPending ? new Vec2(state.mouseWorld.x, state.mouseWorld.y) : null;
        } else {
          state.jointPending = false;
          state.jointAnchorA = null;
        }
        break;

      case TOOL_DELETE:
        if (body && body.type === BODY_DYNAMIC) {
          world.deleteBody(body);
        }
        break;
    }
  }

  /** Handle mouse move. */
  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    state.mouse.set(event.clientX - rect.left, event.clientY - rect.top);
    screenToWorld(state.mouse.x, state.mouse.y, state.mouseWorld);

    if (state.rightMouseDown) {
      const dx = event.clientX - state.rightMouseDownPos.x;
      const dy = event.clientY - state.rightMouseDownPos.y;
      pan(dx, dy);
      return;
    }

    if (state.mouseDown && state.mouseButton === 0) {
      switch (state.currentTool) {
        case TOOL_SELECT:
          if (state.dragStartBody) {
            world.updateDrag(state.mouseWorld);
          }
          break;

        case TOOL_BOX:
          // Preview handled in render
          break;

        case TOOL_CIRCLE:
          // Preview handled in render
          break;

        case TOOL_JOINT:
          // Preview handled in render
          break;
      }
    }
  }

  /** Handle mouse up. */
  function onMouseUp(event) {
    event.preventDefault();
    if (event.button === 2) {
      state.rightMouseDown = false;
      return;
    }

    if (state.mouseButton === 0) {
      screenToWorld(state.mouse.x, state.mouse.y, state.mouseWorld);

      switch (state.currentTool) {
        case TOOL_SELECT:
          if (state.dragStartBody) {
            world.endDrag();
            state.dragStartBody = null;
          }
          break;

        case TOOL_BOX: {
          const dx = Math.abs(state.mouseWorld.x - state.mouseDownWorld.x);
          const dy = Math.abs(state.mouseWorld.y - state.mouseDownWorld.y);
          if (dx > 5 || dy > 5) {
            const cx = (state.mouseWorld.x + state.mouseDownWorld.x) / 2;
            const cy = (state.mouseWorld.y + state.mouseDownWorld.y) / 2;
            world.spawnBox(cx, cy, dx / 2, dy / 2);
          } else {
            // Click - spawn default box
            world.spawnBox(state.mouseWorld.x, state.mouseWorld.y, 40, 40);
          }
          break;
        }

        case TOOL_CIRCLE: {
          const dx = state.mouseWorld.x - state.mouseDownWorld.x;
          const dy = state.mouseWorld.y - state.mouseDownWorld.y;
          const r = Math.hypot(dx, dy);
          if (r > 5) {
            world.spawnCircle(state.mouseDownWorld.x, state.mouseDownWorld.y, r);
          } else {
            world.spawnCircle(state.mouseWorld.x, state.mouseWorld.y, 30);
          }
          break;
        }

        case TOOL_JOINT:
          if (state.jointPending) {
            const body = world.getBodyAt(state.mouseWorld);
            if (body && body.type === BODY_DYNAMIC) {
              world.completeJoint(body, state.mouseWorld);
            } else {
              world.cancelJoint();
            }
            state.jointPending = false;
            state.jointAnchorA = null;
          }
          break;
      }
    }
    state.mouseDown = false;
    state.mouseButton = 0;
  }

  /** Handle wheel (zoom). */
  function onWheel(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    const factor = event.deltaY > 0 ? 1 / 1.15 : 1.15;
    zoomAt(screenX, screenY, factor);
  }

  /** Handle key down. */
  function onKeyDown(event) {
    if (event.repeat) return;
    state.keys.add(event.code);

    // Tool shortcuts
    if (TOOL_KEYS[event.code]) {
      state.currentTool = TOOL_KEYS[event.code];
      state.actions |= TOOL_ACTION[state.currentTool];
      return;
    }

    switch (event.code) {
      case 'Space':
        event.preventDefault();
        state.actions |= ACTION_PAUSE;
        break;
      case 'KeyR':
        event.preventDefault();
        state.actions |= ACTION_RESET;
        break;
      case 'Escape':
        if (state.jointPending) {
          world.cancelJoint();
          state.jointPending = false;
        }
        break;
    }
  }

  /** Handle key up. */
  function onKeyUp(event) {
    state.keys.delete(event.code);
  }

  /** Handle blur (lose focus). */
  function onBlur() {
    state.keys.clear();
    state.mouseDown = false;
    state.rightMouseDown = false;
    if (state.dragStartBody) {
      world.endDrag();
      state.dragStartBody = null;
    }
  }

  /** Handle context menu (disable). */
  function onContextMenu(event) {
    event.preventDefault();
  }

  // Attach listeners
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  /** Get current tool. */
  function getTool() { return state.currentTool; }

  /** Set current tool. */
  function setTool(tool) { state.currentTool = tool; }

  /** Take and clear actions. */
  function takeActions() {
    const a = state.actions;
    state.actions = 0;
    return a;
  }

  /** Get mouse world position. */
  function getMouseWorld(out = new Vec2()) {
    return out.set(state.mouseWorld.x, state.mouseWorld.y);
  }

  /** Get mouse screen position. */
  function getMouseScreen(out = new Vec2()) {
    return out.set(state.mouse.x, state.mouse.y);
  }

  /** Get camera state. */
  function getCamera() { return state.camera; }

  /** Check if dragging. */
  function isDragging() { return state.dragStartBody !== null; }

  /** Check if joint pending. */
  function isJointPending() { return state.jointPending; }

  /** Get joint anchor A. */
  function getJointAnchorA() {
    return state.jointAnchorA;
  }

  /** Get drag preview box. */
  function getBoxPreview(out = {}) {
    if (state.currentTool === TOOL_BOX && state.mouseDown) {
      out.x = Math.min(state.mouseDownWorld.x, state.mouseWorld.x);
      out.y = Math.min(state.mouseDownWorld.y, state.mouseWorld.y);
      out.w = Math.abs(state.mouseWorld.x - state.mouseDownWorld.x);
      out.h = Math.abs(state.mouseWorld.y - state.mouseDownWorld.y);
      return out;
    }
    return null;
  }

  /** Get drag preview circle. */
  function getCirclePreview(out = {}) {
    if (state.currentTool === TOOL_CIRCLE && state.mouseDown) {
      const dx = state.mouseWorld.x - state.mouseDownWorld.x;
      const dy = state.mouseWorld.y - state.mouseDownWorld.y;
      out.x = state.mouseDownWorld.x;
      out.y = state.mouseDownWorld.y;
      out.r = Math.hypot(dx, dy);
      return out;
    }
    return null;
  }

  /** Destroy input handler. */
  function destroy() {
    canvas.removeEventListener('mousedown', onMouseDown);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  }

  return {
    getTool,
    setTool,
    takeActions,
    getMouseWorld,
    getMouseScreen,
    getCamera,
    isDragging,
    isJointPending,
    getJointAnchorA,
    getBoxPreview,
    getCirclePreview,
    screenToWorld,
    worldToScreen,
    destroy,
  };
}