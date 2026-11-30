// Simulation state, spawning, stepping, and high-level world management.

import { PhysicsWorld, Body, BODY_DYNAMIC, BODY_STATIC, SHAPE_BOX, SHAPE_CIRCLE, SHAPE_POLYGON } from './physics.js';
import { Vec2, Geometry, Random } from './math.js';
import { FIELD, STEP, GRAVITY, POLYGON_SIDES, BODY_DEFAULTS, SHOT_SEED, SHOT_START_STEPS, SHOT_PLAY_STEPS, SHOT_END_STEPS } from './config.js';

/** World state snapshot for serialization. */
export class WorldState {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.groundBody = null;
  }

  /** Capture current world state. */
  capture(world) {
    this.bodies = [];
    for (const body of world.getBodies()) {
      this.bodies.push({
        type: body.type,
        shapeType: body.shapeType,
        position: body.position.copy(),
        angle: body.angle,
        linearVelocity: body.linearVelocity.copy(),
        angularVelocity: body.angularVelocity,
        radius: body.radius,
        halfWidth: body.halfWidth,
        halfHeight: body.halfHeight,
        vertices: body.vertices.map(v => v.copy()),
        fixedRotation: body.fixedRotation,
        bullet: body.bullet,
        gravityScale: body.gravityScale,
        linearDamping: body.linearDamping,
        angularDamping: body.angularDamping,
        friction: body.friction,
        restitution: body.restitution,
        density: body.density,
      });
    }
    this.joints = [];
    for (const joint of world.getJoints()) {
      this.joints.push({
        bodyAIndex: world.bodies.indexOf(joint.bodyA),
        bodyBIndex: world.bodies.indexOf(joint.bodyB),
        localAnchorA: joint.localAnchorA.copy(),
        localAnchorB: joint.localAnchorB.copy(),
        length: joint.length,
        frequencyHz: joint.frequencyHz,
        dampingRatio: joint.dampingRatio,
      });
    }
    return this;
  }

  /** Restore world state. */
  restore(world) {
    world.clear();
    // Create ground body first
    const ground = world.createBody({ type: BODY_STATIC, position: { x: FIELD.width / 2, y: FIELD.groundY + 50 } });
    ground.setBox(FIELD.width / 2, 50).computeMass();
    ground.synchronizeFixtures();
    this.groundBody = ground;

    // Create bodies
    const bodyMap = [];
    for (const data of this.bodies) {
      let body;
      switch (data.shapeType) {
        case SHAPE_CIRCLE:
          body = world.createCircle(data.position.x, data.position.y, data.radius, data);
          break;
        case SHAPE_BOX:
          body = world.createBox(data.position.x, data.position.y, data.halfWidth, data.halfHeight, data);
          break;
        case SHAPE_POLYGON:
          body = world.createPolygon(data.position.x, data.position.y, data.vertices, data);
          break;
        default:
          body = world.createBox(data.position.x, data.position.y, data.halfWidth, data.halfHeight, data);
      }
      if (body) {
        body.type = data.type;
        body.position.set(data.position.x, data.position.y);
        body.angle = data.angle;
        body.linearVelocity.set(data.linearVelocity.x, data.linearVelocity.y);
        body.angularVelocity = data.angularVelocity;
        body.fixedRotation = data.fixedRotation;
        body.bullet = data.bullet;
        body.gravityScale = data.gravityScale;
        body.linearDamping = data.linearDamping;
        body.angularDamping = data.angularDamping;
        body.friction = data.friction;
        body.restitution = data.restitution;
        body.density = data.density;
        body.computeMass(data.density);
        body.synchronizeFixtures();
        bodyMap.push(body);
      } else {
        bodyMap.push(null);
      }
    }

    // Create joints
    for (const data of this.joints) {
      const a = bodyMap[data.bodyAIndex];
      const b = bodyMap[data.bodyBIndex];
      if (a && b) {
        const anchorA = a.getWorldPoint(data.localAnchorA);
        const anchorB = b.getWorldPoint(data.localAnchorB);
        world.createDistanceJoint(a, b, anchorA, anchorB, {
          length: data.length,
          frequencyHz: data.frequencyHz,
          dampingRatio: data.dampingRatio,
        });
      }
    }
    return this;
  }
}

/** High-level world manager with spawning tools. */
export class SandboxWorld {
  constructor() {
    this.physics = new PhysicsWorld();
    this.random = new Random(SHOT_SEED);
    this.state = new WorldState();
    this.selectedBody = null;
    this.dragJoint = null;
    this.dragPoint = new Vec2();
    this.jointAnchorA = null;
    this.jointBodyA = null;
    this.initialized = false;
  }

  /** Initialize the world with ground and walls. */
  init() {
    if (this.initialized) return;
    this.physics.clear();

    // Ground
    const ground = this.physics.createBody({
      type: BODY_STATIC,
      position: { x: FIELD.width / 2, y: FIELD.groundY + 50 },
    });
    ground.setBox(FIELD.width / 2, 50).computeMass();
    ground.friction = 0.6;
    ground.restitution = 0.1;
    ground.synchronizeFixtures();

    // Left wall
    const leftWall = this.physics.createBody({
      type: BODY_STATIC,
      position: { x: -50, y: FIELD.height / 2 },
    });
    leftWall.setBox(50, FIELD.height / 2).computeMass();
    leftWall.friction = 0.4;
    leftWall.synchronizeFixtures();

    // Right wall
    const rightWall = this.physics.createBody({
      type: BODY_STATIC,
      position: { x: FIELD.width + 50, y: FIELD.height / 2 },
    });
    rightWall.setBox(50, FIELD.height / 2).computeMass();
    rightWall.friction = 0.4;
    rightWall.synchronizeFixtures();

    // Ceiling
    const ceiling = this.physics.createBody({
      type: BODY_STATIC,
      position: { x: FIELD.width / 2, y: -50 },
    });
    ceiling.setBox(FIELD.width / 2, 50).computeMass();
    ceiling.friction = 0.4;
    ceiling.synchronizeFixtures();

    this.initialized = true;
  }

  /** Reset the world to initial state. */
  reset() {
    this.initialized = false;
    this.selectedBody = null;
    this.dragJoint = null;
    this.jointAnchorA = null;
    this.jointBodyA = null;
    this.init();
  }

  /** Step the simulation. */
  step(dt = STEP) {
    this.physics.step(dt);
  }

  /** Spawn a box at position with given size. */
  spawnBox(x, y, halfWidth, halfHeight, options = {}) {
    this.init();
    const hw = Math.max(10, Math.min(200, halfWidth));
    const hh = Math.max(10, Math.min(200, halfHeight));
    const body = this.physics.createBox(x, y, hw, hh, {
      density: options.density ?? BODY_DEFAULTS.density,
      friction: options.friction ?? BODY_DEFAULTS.friction,
      restitution: options.restitution ?? BODY_DEFAULTS.restitution,
    });
    if (body) {
      // Add slight random rotation for variety
      body.angle = (this.random.next() - 0.5) * 0.3;
      body.synchronizeFixtures();
    }
    return body;
  }

  /** Spawn a circle at position with given radius. */
  spawnCircle(x, y, radius, options = {}) {
    this.init();
    const r = Math.max(10, Math.min(150, radius));
    const body = this.physics.createCircle(x, y, r, {
      density: options.density ?? BODY_DEFAULTS.density,
      friction: options.friction ?? BODY_DEFAULTS.friction,
      restitution: options.restitution ?? BODY_DEFAULTS.restitution,
    });
    if (body) body.synchronizeFixtures();
    return body;
  }

  /** Spawn a regular polygon at position. */
  spawnPolygon(x, y, radius, sides = POLYGON_SIDES, options = {}) {
    this.init();
    const r = Math.max(15, Math.min(150, radius));
    const verts = Geometry.scalePolygon(Geometry.regularPolygon(sides), r);
    const body = this.physics.createPolygon(x, y, verts, {
      density: options.density ?? BODY_DEFAULTS.density,
      friction: options.friction ?? BODY_DEFAULTS.friction,
      restitution: options.restitution ?? BODY_DEFAULTS.restitution,
    });
    if (body) {
      body.angle = (this.random.next() - 0.5) * 0.5;
      body.synchronizeFixtures();
    }
    return body;
  }

  /** Create a distance joint between two bodies at world anchors. */
  createJoint(bodyA, bodyB, anchorA, anchorB, options = {}) {
    return this.physics.createDistanceJoint(bodyA, bodyB, anchorA, anchorB, {
      frequencyHz: options.frequencyHz ?? 4,
      dampingRatio: options.dampingRatio ?? 0.1,
    });
  }

  /** Delete a body. */
  deleteBody(body) {
    return this.physics.destroyBody(body);
  }

  /** Delete a joint. */
  deleteJoint(joint) {
    return this.physics.destroyJoint(joint);
  }

  /** Start dragging a body (mouse joint simulation). */
  startDrag(body, point) {
    if (!body || body.type !== BODY_DYNAMIC) return false;
    this.selectedBody = body;
    this.dragPoint.set(point.x, point.y);
    this.dragJoint = this.physics.createDistanceJoint(body, this.physics.bodies[0], point, point, {
      frequencyHz: 10,
      dampingRatio: 0.7,
    });
    if (this.dragJoint) {
      this.dragJoint.bodyB = this.physics.bodies[0]; // Ground body
      this.dragJoint.localAnchorB = this.physics.bodies[0].getLocalPoint(point);
    }
    return true;
  }

  /** Update drag point. */
  updateDrag(point) {
    if (this.dragJoint) {
      this.dragPoint.set(point.x, point.y);
      this.dragJoint.localAnchorB = this.dragJoint.bodyB.getLocalPoint(point);
    }
  }

  /** End dragging. */
  endDrag() {
    if (this.dragJoint) {
      this.physics.destroyJoint(this.dragJoint);
      this.dragJoint = null;
    }
    this.selectedBody = null;
  }

  /** Start joint creation (first anchor). */
  startJoint(body, point) {
    if (!body || body.type !== BODY_DYNAMIC) return false;
    this.jointBodyA = body;
    this.jointAnchorA = new Vec2(point.x, point.y);
    return true;
  }

  /** Complete joint creation (second anchor). */
  completeJoint(body, point) {
    if (!this.jointBodyA || !body || body.type !== BODY_DYNAMIC || body === this.jointBodyA) {
      this.jointBodyA = null;
      this.jointAnchorA = null;
      return false;
    }
    const joint = this.createJoint(this.jointBodyA, body, this.jointAnchorA, point);
    this.jointBodyA = null;
    this.jointAnchorA = null;
    return joint !== null;
  }

  /** Cancel joint creation. */
  cancelJoint() {
    this.jointBodyA = null;
    this.jointAnchorA = null;
  }

  /** Get body at point (topmost). */
  getBodyAt(point) {
    const bodies = this.physics.queryPoint(point);
    // Return the topmost (last created) dynamic body
    for (let i = bodies.length - 1; i >= 0; i--) {
      if (bodies[i].type === BODY_DYNAMIC) return bodies[i];
    }
    return null;
  }

  /** Ray cast from point in direction. */
  rayCast(from, to) {
    return this.physics.rayCast(from, to);
  }

  /** Capture state for screenshots/save. */
  captureState() {
    return this.state.capture(this.physics);
  }

  /** Restore state. */
  restoreState(state) {
    return state.restore(this.physics);
  }

  /** Get all dynamic bodies. */
  getDynamicBodies() {
    return this.physics.getBodies().filter(b => b.type === BODY_DYNAMIC);
  }

  /** Get all bodies including the static ground and walls. */
  getBodies() {
    return this.physics.getBodies();
  }

  /** Get all joints. */
  getJoints() {
    return this.physics.getJoints();
  }

  /** Get ground body. */
  getGroundBody() {
    return this.physics.bodies[0];
  }
}

/** Create a sandbox world instance. */
export function createWorld() {
  return new SandboxWorld();
}