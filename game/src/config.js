// Every tuning number and colour in one place. The playfield is a fixed 1600x900 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1600, height: 900, groundY: 850 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Gravity vector (pixels per second squared). */
export const GRAVITY = { x: 0, y: 980 };

/** How many physics sub-steps per frame for stability. */
export const SUB_STEPS = 8;

/** Linear and angular damping (per second). */
export const LINEAR_DAMPING = 0.02;
export const ANGULAR_DAMPING = 0.05;

/** Default body properties. */
export const BODY_DEFAULTS = {
  density: 1.0,
  friction: 0.4,
  restitution: 0.15,
  maxForce: 1e6,
};

/** Maximum bodies in the world (pool allocated once at boot). */
export const MAX_BODIES = 512;

/** Maximum joints in the world. */
export const MAX_JOINTS = 256;

/** Camera zoom limits. */
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4.0;
export const ZOOM_SPEED = 1.15;

/** Tool identifiers. */
export const TOOL_SELECT = 'select';
export const TOOL_BOX = 'box';
export const TOOL_CIRCLE = 'circle';
export const TOOL_POLYGON = 'polygon';
export const TOOL_JOINT = 'joint';
export const TOOL_DELETE = 'delete';

/** Polygon tool: number of vertices for regular polygon. */
export const POLYGON_SIDES = 5;

/** Colours and styling. */
export const PALETTE = {
  backdrop: '#0d0f14',
  sky: '#141820',
  ground: '#1e2430',
  groundLine: '#2a3240',
  grid: '#1a1f2a',
  gridMajor: '#222838',
  bodyFill: '#2d3a4f',
  bodyStroke: '#4a5d78',
  bodyStrokeActive: '#6ec6ff',
  bodyFillActive: '#3a4d6b',
  jointColor: '#f2c94c',
  jointAnchor: '#ff6b6b',
  toolboxBg: '#161b26',
  toolboxBorder: '#2a3240',
  toolIcon: '#a8b4cc',
  toolIconActive: '#ffffff',
  toolIconHot: '#f2c94c',
  text: '#e8ecf3',
  textMuted: '#7a8496',
  textDim: '#5a6274',
  panelBg: '#1a1f2a',
  panelBorder: '#2a3240',
  overlayBg: 'rgba(13,15,20,0.85)',
};

/** Font stack. */
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace';

/** UI dimensions. */
export const TOOLBOX = { width: 72, item: 56, padding: 8, radius: 8 };
export const PANEL = { width: 320, padding: 16, line: 24, radius: 10 };
export const HELP_LINES = [
  '1 Select   2 Box   3 Circle',
  '4 Polygon  5 Joint  6 Delete',
  'Space Pause   R Reset',
  'Drag to move / spawn / connect',
  'Scroll to zoom   Right-drag to pan',
];

/** Screenshot staging. */
export const SHOT_SEED = 0xC0FFEE;
export const SHOT_START_STEPS = 120;
export const SHOT_PLAY_STEPS = 1800;
export const SHOT_END_STEPS = 3600;
export const MAX_FRAME = 0.25;