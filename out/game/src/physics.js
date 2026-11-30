// Rigid body physics: bodies, shapes, contacts, constraints, and the solver.
// Uses impulse-based sequential velocity solver with position correction (Baumgarte).

import { Vec2, Mat22, Transform, AABB, Geometry } from './math.js';
import { FIELD, GRAVITY, STEP, SUB_STEPS, LINEAR_DAMPING, ANGULAR_DAMPING, BODY_DEFAULTS, MAX_BODIES, MAX_JOINTS } from './config.js';

/** Shape types. */
export const SHAPE_CIRCLE = 0;
export const SHAPE_BOX = 1;
export const SHAPE_POLYGON = 2;

/** Body type: 0 = static, 1 = dynamic. */
export const BODY_STATIC = 0;
export const BODY_DYNAMIC = 1;

/** Joint types. */
export const JOINT_DISTANCE = 0;

/** Contact manifold for a pair of bodies. */
export class Contact {
  constructor() {
    this.bodyA = null;
    this.bodyB = null;
    this.normal = new Vec2();
    this.points = [];
    this.pointCount = 0;
    this.friction = 0;
    this.restitution = 0;
  }

  /** A single contact point. */
  static createPoint() {
    return {
      localA: new Vec2(),
      localB: new Vec2(),
      normalImpulse: 0,
      tangentImpulse: 0,
      separation: 0,
      rA: new Vec2(),
      rB: new Vec2(),
      normalMass: 0,
      tangentMass: 0,
      bias: 0,
    };
  }
}

/** Distance joint constraint. */
export class DistanceJoint {
  constructor() {
    this.bodyA = null;
    this.bodyB = null;
    this.localAnchorA = new Vec2();
    this.localAnchorB = new Vec2();
    this.length = 0;
    this.frequencyHz = 0;
    this.dampingRatio = 0;
    this.impulse = 0;
    this.gamma = 0;
    this.bias = 0;
    this.mass = 0;
  }
}

/** Rigid body. */
export class Body {
  constructor() {
    this.type = BODY_DYNAMIC;
    this.shapeType = SHAPE_BOX;
    this.position = new Vec2();
    this.angle = 0;
    this.linearVelocity = new Vec2();
    this.angularVelocity = 0;
    this.force = new Vec2();
    this.torque = 0;
    this.mass = 1;
    this.invMass = 1;
    this.inertia = 1;
    this.invInertia = 1;
    this.linearDamping = LINEAR_DAMPING;
    this.angularDamping = ANGULAR_DAMPING;
    this.gravityScale = 1;
    this.sleeping = false;
    this.awake = true;
    this.active = true;
    this.bullet = false;
    this.fixedRotation = false;

    // Shape data
    this.radius = 1;           // Circle radius
    this.halfWidth = 1;        // Box half-width
    this.halfHeight = 1;       // Box half-height
    this.vertices = [];        // Polygon vertices (local space)
    this.normals = [];         // Polygon edge normals (local space)
    this.vertexCount = 0;

    // Broad-phase
    this.aabb = new AABB();
    this.aabbDirty = true;

    // User data
    this.userData = null;
  }

  /** Reset body to defaults. */
  reset() {
    this.type = BODY_DYNAMIC;
    this.shapeType = SHAPE_BOX;
    this.position.set(0, 0);
    this.angle = 0;
    this.linearVelocity.set(0, 0);
    this.angularVelocity = 0;
    this.force.set(0, 0);
    this.torque = 0;
    this.mass = 1;
    this.invMass = 1;
    this.inertia = 1;
    this.invInertia = 1;
    this.linearDamping = LINEAR_DAMPING;
    this.angularDamping = ANGULAR_DAMPING;
    this.gravityScale = 1;
    this.sleeping = false;
    this.awake = true;
    this.active = true;
    this.bullet = false;
    this.fixedRotation = false;
    this.radius = 1;
    this.halfWidth = 1;
    this.halfHeight = 1;
    this.vertices = [];
    this.normals = [];
    this.vertexCount = 0;
    this.aabb.lower.set(-1, -1);
    this.aabb.upper.set(1, 1);
    this.aabbDirty = true;
    return this;
  }

  /** Set as circle shape. */
  setCircle(radius) {
    this.shapeType = SHAPE_CIRCLE;
    this.radius = radius;
    this.vertices = [];
    this.normals = [];
    this.vertexCount = 0;
    return this;
  }

  /** Set as box shape. */
  setBox(hw, hh) {
    this.shapeType = SHAPE_BOX;
    this.halfWidth = hw;
    this.halfHeight = hh;
    this.vertices = [
      new Vec2(-hw, -hh),
      new Vec2(hw, -hh),
      new Vec2(hw, hh),
      new Vec2(-hw, hh),
    ];
    this.normals = [
      new Vec2(0, -1),
      new Vec2(1, 0),
      new Vec2(0, 1),
      new Vec2(-1, 0),
    ];
    this.vertexCount = 4;
    return this;
  }

  /** Set as polygon shape (vertices in local space, CCW). */
  setPolygon(verts) {
    this.shapeType = SHAPE_POLYGON;
    this.vertices = verts.map(v => new Vec2(v.x, v.y));
    this.vertexCount = this.vertices.length;
    this.normals = [];
    for (let i = 0; i < this.vertexCount; i++) {
      const a = this.vertices[i];
      const b = this.vertices[(i + 1) % this.vertexCount];
      const edge = Vec2.sub(b, a);
      this.normals.push(new Vec2(-edge.y, edge.x).normalize());
    }
    this.halfWidth = this.halfHeight = this.radius = 0;
    return this;
  }

  /** Recompute mass properties from shape and density. */
  computeMass(density = BODY_DEFAULTS.density) {
    if (this.type === BODY_STATIC) {
      this.mass = this.invMass = 0;
      this.inertia = this.invInertia = 0;
      return this;
    }

    let area = 0, mass = 0, inertia = 0, center = new Vec2();

    switch (this.shapeType) {
      case SHAPE_CIRCLE: {
        area = Math.PI * this.radius * this.radius;
        mass = area * density;
        center.set(0, 0);
        inertia = mass * (0.5 * this.radius * this.radius);
        break;
      }
      case SHAPE_BOX: {
        const w = this.halfWidth * 2, h = this.halfHeight * 2;
        area = w * h;
        mass = area * density;
        center.set(0, 0);
        inertia = mass * (w * w + h * h) / 12;
        break;
      }
      case SHAPE_POLYGON: {
        area = Geometry.polygonArea(this.vertices);
        mass = Math.abs(area) * density;
        center = Geometry.polygonCentroid(this.vertices);
        inertia = Geometry.polygonInertia(this.vertices, mass);
        // Shift vertices to centre of mass
        for (const v of this.vertices) v.sub(center);
        // Recompute normals after shift
        this.normals = [];
        for (let i = 0; i < this.vertexCount; i++) {
          const a = this.vertices[i];
          const b = this.vertices[(i + 1) % this.vertexCount];
          const edge = Vec2.sub(b, a);
          this.normals.push(new Vec2(-edge.y, edge.x).normalize());
        }
        break;
      }
    }

    this.mass = mass;
    this.invMass = mass > 0 ? 1 / mass : 0;
    this.inertia = inertia + mass * center.len2();
    this.invInertia = this.inertia > 0 && !this.fixedRotation ? 1 / this.inertia : 0;
    return this;
  }

  /** Get world-space transform. */
  getTransform(out = new Transform()) {
    out.p.set(this.position.x, this.position.y);
    out.q.setAngle(this.angle);
    return out;
  }

  /** Get world-space position of a local point. */
  getWorldPoint(local, out = new Vec2()) {
    const xf = this.getTransform();
    return xf.mulVec(local, out);
  }

  /** Get world-space vector of a local vector. */
  getWorldVector(local, out = new Vec2()) {
    const xf = this.getTransform();
    const v = xf.mulVec(local);
    out.set(v.x, v.y);
    return out;
  }

  /** Get local point from world point. */
  getLocalPoint(world, out = new Vec2()) {
    const xf = this.getTransform();
    return xf.mulVecT(world, out);
  }

  /** Get local vector from world vector. */
  getLocalVector(world, out = new Vec2()) {
    const xf = this.getTransform();
    const v = xf.mulVecT(world);
    out.set(v.x, v.y);
    return out;
  }

  /** Apply force at world point. */
  applyForce(force, point) {
    if (this.type !== BODY_DYNAMIC || !this.awake) return;
    this.force.add(force);
    this.torque += Vec2.sub(point, this.position).cross(force);
  }

  /** Apply impulse at world point. */
  applyLinearImpulse(impulse, point, wake = true) {
    if (this.type !== BODY_DYNAMIC) return;
    if (wake && !this.awake) { this.awake = true; this.sleeping = false; }
    this.linearVelocity.add(Vec2.scale(impulse, this.invMass));
    this.angularVelocity += this.invInertia * Vec2.sub(point, this.position).cross(impulse);
  }

  /** Apply angular impulse. */
  applyAngularImpulse(impulse, wake = true) {
    if (this.type !== BODY_DYNAMIC) return;
    if (wake && !this.awake) { this.awake = true; this.sleeping = false; }
    this.angularVelocity += this.invInertia * impulse;
  }

  /** Synchronize fixtures (update AABB). */
  synchronizeFixtures() {
    if (this.aabbDirty) {
      this.computeAABB();
      this.aabbDirty = false;
    }
  }

  /** Compute AABB in world space. */
  computeAABB() {
    const xf = this.getTransform();
    switch (this.shapeType) {
      case SHAPE_CIRCLE: {
        const c = xf.mulVec(new Vec2(0, 0));
        const r = this.radius;
        this.aabb.lower.set(c.x - r, c.y - r);
        this.aabb.upper.set(c.x + r, c.y + r);
        break;
      }
      case SHAPE_BOX:
      case SHAPE_POLYGON: {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const v of this.vertices) {
          const w = xf.mulVec(v);
          if (w.x < minX) minX = w.x;
          if (w.y < minY) minY = w.y;
          if (w.x > maxX) maxX = w.x;
          if (w.y > maxY) maxY = w.y;
        }
        if (this.shapeType === SHAPE_BOX) {
          const r = Math.max(this.halfWidth, this.halfHeight);
          minX -= r; minY -= r; maxX += r; maxY += r;
        }
        this.aabb.lower.set(minX, minY);
        this.aabb.upper.set(maxX, maxY);
        break;
      }
    }
    // Add a small margin
    const margin = 0.5;
    this.aabb.lower.x -= margin; this.aabb.lower.y -= margin;
    this.aabb.upper.x += margin; this.aabb.upper.y += margin;
  }

  /** Test if a point is inside the body. */
  testPoint(point) {
    const local = this.getLocalPoint(point);
    switch (this.shapeType) {
      case SHAPE_CIRCLE:
        return local.len2() <= this.radius * this.radius;
      case SHAPE_BOX:
        return Math.abs(local.x) <= this.halfWidth && Math.abs(local.y) <= this.halfHeight;
      case SHAPE_POLYGON:
        return Geometry.pointInPolygon(local, this.vertices);
    }
    return false;
  }

  /** Ray cast against the body. */
  rayCast(p1, p2, maxFraction = 1) {
    const localP1 = this.getLocalPoint(p1);
    const localP2 = this.getLocalPoint(p2);
    const d = Vec2.sub(localP2, localP1);

    switch (this.shapeType) {
      case SHAPE_CIRCLE: {
        const m = Vec2.sub(localP1, new Vec2(0, 0));
        const b = m.dot(d);
        const c = m.len2() - this.radius * this.radius;
        if (c > 0 && b > 0) return null;
        const disc = b * b - c;
        if (disc < 0) return null;
        const t = -b - Math.sqrt(disc);
        if (t < 0 || t > d.len2()) return null;
        return { fraction: t / d.len2(), normal: Vec2.scale(d, 1 / d.len()) };
      }
      case SHAPE_BOX:
      case SHAPE_POLYGON: {
        let tmin = 0, tmax = maxFraction;
        const n = this.vertexCount > 0 ? this.vertexCount : 4;
        const verts = this.vertexCount > 0 ? this.vertices : [
          new Vec2(-this.halfWidth, -this.halfHeight),
          new Vec2(this.halfWidth, -this.halfHeight),
          new Vec2(this.halfWidth, this.halfHeight),
          new Vec2(-this.halfWidth, this.halfHeight),
        ];
        const norms = this.vertexCount > 0 ? this.normals : [
          new Vec2(0, -1), new Vec2(1, 0), new Vec2(0, 1), new Vec2(-1, 0),
        ];
        for (let i = 0; i < n; i++) {
          const num = norms[i].dot(Vec2.sub(verts[i], localP1));
          const den = norms[i].dot(d);
          if (den === 0) {
            if (num < 0) return null;
          } else {
            const t = num / den;
            if (den < 0) { if (t > tmin) tmin = t; }
            else { if (t < tmax) tmax = t; }
            if (tmin > tmax) return null;
          }
        }
        return { fraction: tmin, normal: this.getWorldVector(norms[0]) };
      }
    }
    return null;
  }
}

/** Contact solver. */
export class ContactSolver {
  constructor() {
    this.contacts = [];
    this.contactPool = [];
    for (let i = 0; i < 1024; i++) this.contactPool.push(new Contact());
  }

  /** Get a contact from the pool. */
  allocate() {
    if (this.contactPool.length > 0) return this.contactPool.pop();
    return new Contact();
  }

  /** Return a contact to the pool. */
  free(contact) {
    contact.bodyA = contact.bodyB = null;
    contact.points = [];
    contact.pointCount = 0;
    this.contactPool.push(contact);
  }

  /** Clear all contacts. */
  clear() {
    for (const c of this.contacts) this.free(c);
    this.contacts = [];
  }

  /** Create contacts for all overlapping body pairs. */
  collide(bodies) {
    this.clear();
    const broadPhasePairs = [];

    // Broad phase: AABB overlap
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (!a.active || a.type === BODY_STATIC && !a.awake) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (!b.active || b.type === BODY_STATIC && !b.awake) continue;
        if (!a.awake && !b.awake) continue;
        if (AABB.testOverlap(a.aabb, b.aabb)) {
          broadPhasePairs.push([a, b]);
        }
      }
    }

    // Narrow phase: create contacts
    for (const [a, b] of broadPhasePairs) {
      const contacts = this.createContacts(a, b);
      if (contacts) this.contacts.push(contacts);
    }
  }

  /** Create contact manifold for a pair of bodies. */
  createContacts(a, b) {
    const contact = this.allocate();
    contact.bodyA = a;
    contact.bodyB = b;
    contact.friction = Math.sqrt(a.friction ?? BODY_DEFAULTS.friction * b.friction ?? BODY_DEFAULTS.friction);
    contact.restitution = Math.max(a.restitution ?? BODY_DEFAULTS.restitution, b.restitution ?? BODY_DEFAULTS.restitution);

    let manifold = null;
    if (a.shapeType === SHAPE_CIRCLE && b.shapeType === SHAPE_CIRCLE) {
      manifold = this.collideCircles(a, b);
    } else if (a.shapeType === SHAPE_CIRCLE && b.shapeType !== SHAPE_CIRCLE) {
      manifold = this.collidePolygonCircle(b, a);
      if (manifold) {
        contact.normal.neg();
        const tmp = contact.bodyA; contact.bodyA = contact.bodyB; contact.bodyB = tmp;
      }
    } else if (a.shapeType !== SHAPE_CIRCLE && b.shapeType === SHAPE_CIRCLE) {
      manifold = this.collidePolygonCircle(a, b);
    } else {
      manifold = this.collidePolygons(a, b);
    }

    if (!manifold || manifold.pointCount === 0) {
      this.free(contact);
      return null;
    }
    contact.points = manifold.points;
    contact.pointCount = manifold.pointCount;
    contact.normal.set(manifold.normal.x, manifold.normal.y);
    return contact;
  }

  /** Circle-circle collision. */
  collideCircles(a, b) {
    const ca = a.getWorldPoint(new Vec2(0, 0));
    const cb = b.getWorldPoint(new Vec2(0, 0));
    const res = Geometry.circleCircle(ca, a.radius, cb, b.radius);
    if (!res) return null;
    const manifold = { normal: res.normal, points: [], pointCount: 1 };
    const point = Contact.createPoint();
    point.localA = a.getLocalPoint(Vec2.add(ca, Vec2.scale(res.normal, a.radius)));
    point.localB = b.getLocalPoint(Vec2.sub(cb, Vec2.scale(res.normal, b.radius)));
    point.separation = -res.depth;
    manifold.points.push(point);
    return manifold;
  }

  /** Polygon-circle collision. */
  collidePolygonCircle(poly, circle) {
    const res = Geometry.polygonCircle(poly.vertices, circle.getWorldPoint(new Vec2(0, 0)), circle.radius);
    if (!res) return null;
    const manifold = { normal: res.normal, points: [], pointCount: 1 };
    const point = Contact.createPoint();
    const cp = Vec2.sub(circle.getWorldPoint(new Vec2(0, 0)), Vec2.scale(res.normal, circle.radius));
    point.localA = poly.getLocalPoint(cp);
    point.localB = circle.getLocalPoint(cp);
    point.separation = -res.depth;
    manifold.points.push(point);
    return manifold;
  }

  /** Polygon-polygon collision (SAT with clipping). */
  collidePolygons(a, b) {
    const res = Geometry.polygonPolygon(a.vertices, b.vertices);
    if (!res) return null;

    // Find reference and incident edges
    const edgeA = this.findReferenceEdge(a, res.normal);
    const edgeB = this.findIncidentEdge(b, Vec2.neg(res.normal.copy()));

    // Clip incident edge against reference edge
    const points = this.clipSegment(edgeB, edgeA, res.normal);
    if (points.length === 0) return null;

    const manifold = { normal: res.normal, points: [], pointCount: 0 };
    for (const p of points) {
      if (manifold.pointCount >= 2) break; // Max 2 contact points
      const point = Contact.createPoint();
      const localA = a.getLocalPoint(p);
      const localB = b.getLocalPoint(p);
      const sep = res.normal.dot(Vec2.sub(p, a.getWorldPoint(localA)));
      if (sep > 0.5) continue; // Reject deep penetrations from clipping
      point.localA = localA;
      point.localB = localB;
      point.separation = sep - res.depth;
      manifold.points.push(point);
      manifold.pointCount++;
    }
    return manifold.pointCount > 0 ? manifold : null;
  }

  /** Find reference edge on polygon A most aligned with normal. */
  findReferenceEdge(body, normal) {
    const localNormal = body.getLocalVector(normal);
    let best = -Infinity, bestIdx = 0;
    for (let i = 0; i < body.vertexCount; i++) {
      const dot = localNormal.dot(body.normals[i]);
      if (dot > best) { best = dot; bestIdx = i; }
    }
    const v1 = body.getWorldPoint(body.vertices[bestIdx]);
    const v2 = body.getWorldPoint(body.vertices[(bestIdx + 1) % body.vertexCount]);
    return { v1, v2, normal: body.getWorldVector(body.normals[bestIdx]) };
  }

  /** Find incident edge on polygon B most anti-aligned with normal. */
  findIncidentEdge(body, normal) {
    const localNormal = body.getLocalVector(normal);
    let best = Infinity, bestIdx = 0;
    for (let i = 0; i < body.vertexCount; i++) {
      const dot = localNormal.dot(body.normals[i]);
      if (dot < best) { best = dot; bestIdx = i; }
    }
    const v1 = body.getWorldPoint(body.vertices[bestIdx]);
    const v2 = body.getWorldPoint(body.vertices[(bestIdx + 1) % body.vertexCount]);
    return { v1, v2 };
  }

  /** Clip segment against reference edge half-planes. */
  clipSegment(incident, reference, normal) {
    const refDir = Vec2.sub(reference.v2, reference.v1).normalize();
    const refNormal = new Vec2(-refDir.y, refDir.x);
    const d1 = refNormal.dot(Vec2.sub(incident.v1, reference.v1));
    const d2 = refNormal.dot(Vec2.sub(incident.v2, reference.v1));
    let out = [];
    if (d1 >= 0) out.push(incident.v1);
    if (d2 >= 0) out.push(incident.v2);
    if (d1 * d2 < 0) {
      const t = d1 / (d1 - d2);
      out.push(Vec2.add(incident.v1, Vec2.scale(Vec2.sub(incident.v2, incident.v1), t)));
    }
    // Clip against second plane
    const d3 = -refNormal.dot(Vec2.sub(out[0] ?? incident.v1, reference.v2));
    const d4 = -refNormal.dot(Vec2.sub(out[1] ?? incident.v2, reference.v2));
    const final = [];
    if (d3 >= 0) final.push(out[0] ?? incident.v1);
    if (d4 >= 0) final.push(out[1] ?? incident.v2);
    if ((d3 * d4 < 0) && out.length > 0) {
      const t = d3 / (d3 - d4);
      final.push(Vec2.add(out[0], Vec2.scale(Vec2.sub(out[1] ?? incident.v2, out[0]), t)));
    }
    return final;
  }

  /** Initialize velocity constraints for all contacts. */
  initVelocityConstraints(dt) {
    for (const c of this.contacts) {
      const a = c.bodyA, b = c.bodyB;
      const invMassA = a.invMass, invMassB = b.invMass;
      const invInertiaA = a.invInertia, invInertiaB = b.invInertia;

      for (const p of c.points) {
        const rA = a.getWorldVector(p.localA);
        const rB = b.getWorldVector(p.localB);
        p.rA.set(rA.x, rA.y);
        p.rB.set(rB.x, rB.y);

        // Normal mass
        const rnA = rA.cross(c.normal);
        const rnB = rB.cross(c.normal);
        const kNormal = invMassA + invMassB + invInertiaA * rnA * rnA + invInertiaB * rnB * rnB;
        p.normalMass = kNormal > 0 ? 1 / kNormal : 0;

        // Tangent mass
        const tangent = new Vec2(-c.normal.y, c.normal.x);
        const rtA = rA.cross(tangent);
        const rtB = rB.cross(tangent);
        const kTangent = invMassA + invMassB + invInertiaA * rtA * rtA + invInertiaB * rtB * rtB;
        p.tangentMass = kTangent > 0 ? 1 / kTangent : 0;

        // Bias for position correction (Baumgarte)
        p.bias = -0.2 * Math.min(0, p.separation + 0.01) / dt;
      }
    }
  }

  /** Warm start: apply cached impulses. */
  warmStart() {
    for (const c of this.contacts) {
      const a = c.bodyA, b = c.bodyB;
      const invMassA = a.invMass, invMassB = b.invMass;
      const invInertiaA = a.invInertia, invInertiaB = b.invInertia;
      const tangent = new Vec2(-c.normal.y, c.normal.x);

      for (const p of c.points) {
        const P = Vec2.add(
          Vec2.scale(c.normal, p.normalImpulse),
          Vec2.scale(tangent, p.tangentImpulse)
        );
        a.linearVelocity.sub(Vec2.scale(P, invMassA));
        a.angularVelocity -= invInertiaA * p.rA.cross(P);
        b.linearVelocity.add(Vec2.scale(P, invMassB));
        b.angularVelocity += invInertiaB * p.rB.cross(P);
      }
    }
  }

  /** Solve velocity constraints. */
  solveVelocityConstraints() {
    for (const c of this.contacts) {
      const a = c.bodyA, b = c.bodyB;
      const invMassA = a.invMass, invMassB = b.invMass;
      const invInertiaA = a.invInertia, invInertiaB = b.invInertia;
      const tangent = new Vec2(-c.normal.y, c.normal.x);

      for (const p of c.points) {
        // Relative velocity at contact
        const vA = Vec2.add(a.linearVelocity, Vec2.crossScalar(a.angularVelocity, p.rA));
        const vB = Vec2.add(b.linearVelocity, Vec2.crossScalar(b.angularVelocity, p.rB));
        const dv = Vec2.sub(vB, vA);

        // Normal impulse
        const vn = dv.dot(c.normal);
        let dPn = p.normalMass * (-vn + p.bias);
        const newPn = Math.max(p.normalImpulse + dPn, 0);
        dPn = newPn - p.normalImpulse;
        p.normalImpulse = newPn;
        const Pn = Vec2.scale(c.normal, dPn);
        a.linearVelocity.sub(Vec2.scale(Pn, invMassA));
        a.angularVelocity -= invInertiaA * p.rA.cross(Pn);
        b.linearVelocity.add(Vec2.scale(Pn, invMassB));
        b.angularVelocity += invInertiaB * p.rB.cross(Pn);

        // Tangent impulse (friction)
        const vt = dv.dot(tangent);
        let dPt = p.tangentMass * (-vt);
        const maxPt = c.friction * p.normalImpulse;
        const newPt = Math.max(Math.min(p.tangentImpulse + dPt, maxPt), -maxPt);
        dPt = newPt - p.tangentImpulse;
        p.tangentImpulse = newPt;
        const Pt = Vec2.scale(tangent, dPt);
        a.linearVelocity.sub(Vec2.scale(Pt, invMassA));
        a.angularVelocity -= invInertiaA * p.rA.cross(Pt);
        b.linearVelocity.add(Vec2.scale(Pt, invMassB));
        b.angularVelocity += invInertiaB * p.rB.cross(Pt);
      }
    }
  }

  /** Solve position constraints (penetration correction). */
  solvePositionConstraints() {
    let maxCorrection = 0;
    for (const c of this.contacts) {
      const a = c.bodyA, b = c.bodyB;
      const invMassA = a.invMass, invMassB = b.invMass;
      const invInertiaA = a.invInertia, invInertiaB = b.invInertia;

      for (const p of c.points) {
        const rA = a.getWorldVector(p.localA);
        const rB = b.getWorldVector(p.localB);
        const normal = c.normal;

        // Current separation
        const pA = Vec2.add(a.position, rA);
        const pB = Vec2.add(b.position, rB);
        const separation = Vec2.sub(pB, pA).dot(normal);

        const cSep = Math.max(separation, -0.05);
        const impulse = -0.8 * cSep / (invMassA + invMassB + invInertiaA * rA.cross(normal) ** 2 + invInertiaB * rB.cross(normal) ** 2);
        if (impulse > maxCorrection) maxCorrection = impulse;

        const P = Vec2.scale(normal, impulse);
        a.position.sub(Vec2.scale(P, invMassA));
        a.angle -= invInertiaA * rA.cross(P);
        b.position.add(Vec2.scale(P, invMassB));
        b.angle += invInertiaB * rB.cross(P);

        a.aabbDirty = true;
        b.aabbDirty = true;
      }
    }
    return maxCorrection;
  }
}

/** Distance joint solver. */
export class JointSolver {
  constructor() {
    this.joints = [];
  }

  /** Add a joint to the solver. */
  add(joint) { this.joints.push(joint); }

  /** Clear all joints. */
  clear() { this.joints = []; }

  /** Initialize velocity constraints. */
  initVelocityConstraints(dt) {
    for (const j of this.joints) {
      const a = j.bodyA, b = j.bodyB;
      const rA = a.getWorldVector(j.localAnchorA);
      const rB = b.getWorldVector(j.localAnchorB);
      j.rA = rA; j.rB = rB;

      const d = Vec2.add(Vec2.sub(b.position, a.position), Vec2.sub(rB, rA));
      const len = d.len();
      if (len > 0) {
        j.normal = Vec2.scale(d, 1 / len);
      } else {
        j.normal.set(0, 0);
      }

      // Effective mass
      const crnA = rA.cross(j.normal);
      const crnB = rB.cross(j.normal);
      const invMass = a.invMass + b.invMass + a.invInertia * crnA * crnA + b.invInertia * crnB * crnB;
      j.mass = invMass > 0 ? 1 / invMass : 0;

      // Soft constraint (spring-damper)
      if (j.frequencyHz > 0) {
        const c = d.len() - j.length;
        const omega = 2 * Math.PI * j.frequencyHz;
        const d_ = 2 * j.mass * j.dampingRatio * omega;
        const k = j.mass * omega * omega;
        j.gamma = dt * (d_ + dt * k);
        j.gamma = j.gamma !== 0 ? 1 / j.gamma : 0;
        j.bias = c * dt * k * j.gamma;
        j.mass += j.gamma;
        j.mass = j.mass !== 0 ? 1 / j.mass : 0;
      } else {
        j.gamma = 0;
        j.bias = 0;
      }
    }
  }

  /** Warm start. */
  warmStart() {
    for (const j of this.joints) {
      const a = j.bodyA, b = j.bodyB;
      const P = Vec2.scale(j.normal, j.impulse);
      a.linearVelocity.sub(Vec2.scale(P, a.invMass));
      a.angularVelocity -= a.invInertia * j.rA.cross(P);
      b.linearVelocity.add(Vec2.scale(P, b.invMass));
      b.angularVelocity += b.invInertia * j.rB.cross(P);
    }
  }

  /** Solve velocity constraints. */
  solveVelocityConstraints() {
    for (const j of this.joints) {
      const a = j.bodyA, b = j.bodyB;
      const vA = Vec2.add(a.linearVelocity, Vec2.crossScalar(a.angularVelocity, j.rA));
      const vB = Vec2.add(b.linearVelocity, Vec2.crossScalar(b.angularVelocity, j.rB));
      const dv = Vec2.sub(vB, vA);
      const cDot = dv.dot(j.normal);
      let impulse = -j.mass * (cDot + j.bias + j.gamma * j.impulse);
      j.impulse += impulse;
      const P = Vec2.scale(j.normal, impulse);
      a.linearVelocity.sub(Vec2.scale(P, a.invMass));
      a.angularVelocity -= a.invInertia * j.rA.cross(P);
      b.linearVelocity.add(Vec2.scale(P, b.invMass));
      b.angularVelocity += b.invInertia * j.rB.cross(P);
    }
  }

  /** Solve position constraints. */
  solvePositionConstraints() {
    let maxError = 0;
    for (const j of this.joints) {
      const a = j.bodyA, b = j.bodyB;
      const rA = a.getWorldVector(j.localAnchorA);
      const rB = b.getWorldVector(j.localAnchorB);
      const d = Vec2.add(Vec2.sub(b.position, a.position), Vec2.sub(rB, rA));
      const len = d.len();
      if (len === 0) continue;
      const normal = Vec2.scale(d, 1 / len);
      const c = len - j.length;
      const error = Math.abs(c);
      if (error > maxError) maxError = error;
      if (error < 0.01) continue;
      const crnA = rA.cross(normal);
      const crnB = rB.cross(normal);
      const invMass = a.invMass + b.invMass + a.invInertia * crnA * crnA + b.invInertia * crnB * crnB;
      const impulse = -c / invMass;
      const P = Vec2.scale(normal, impulse);
      a.position.sub(Vec2.scale(P, a.invMass));
      a.angle -= a.invInertia * rA.cross(P);
      b.position.add(Vec2.scale(P, b.invMass));
      b.angle += b.invInertia * rB.cross(P);
      a.aabbDirty = true;
      b.aabbDirty = true;
    }
    return maxError;
  }
}

/** Physics world: manages bodies, joints, and the simulation step. */
export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.contactSolver = new ContactSolver();
    this.jointSolver = new JointSolver();
    this.gravity = new Vec2(GRAVITY.x, GRAVITY.y);
    this.stepCount = 0;
  }

  /** Create a new body and add to world. */
  createBody(options = {}) {
    if (this.bodies.length >= MAX_BODIES) return null;
    const body = new Body().reset();
    if (options.type !== undefined) body.type = options.type;
    if (options.position) body.position.set(options.position.x, options.position.y);
    if (options.angle !== undefined) body.angle = options.angle;
    if (options.linearVelocity) body.linearVelocity.set(options.linearVelocity.x, options.linearVelocity.y);
    if (options.angularVelocity !== undefined) body.angularVelocity = options.angularVelocity;
    if (options.fixedRotation) body.fixedRotation = options.fixedRotation;
    if (options.bullet) body.bullet = options.bullet;
    if (options.gravityScale !== undefined) body.gravityScale = options.gravityScale;
    if (options.linearDamping !== undefined) body.linearDamping = options.linearDamping;
    if (options.angularDamping !== undefined) body.angularDamping = options.angularDamping;
    if (options.friction !== undefined) body.friction = options.friction;
    if (options.restitution !== undefined) body.restitution = options.restitution;
    if (options.density !== undefined) body.density = options.density;
    this.bodies.push(body);
    return body;
  }

  /** Create a circle body. */
  createCircle(x, y, radius, options = {}) {
    const body = this.createBody({ ...options, position: { x, y } });
    if (!body) return null;
    body.setCircle(radius).computeMass(options.density);
    body.synchronizeFixtures();
    return body;
  }

  /** Create a box body. */
  createBox(x, y, halfWidth, halfHeight, options = {}) {
    const body = this.createBody({ ...options, position: { x, y } });
    if (!body) return null;
    body.setBox(halfWidth, halfHeight).computeMass(options.density);
    body.synchronizeFixtures();
    return body;
  }

  /** Create a polygon body. */
  createPolygon(x, y, vertices, options = {}) {
    const body = this.createBody({ ...options, position: { x, y } });
    if (!body) return null;
    body.setPolygon(vertices).computeMass(options.density);
    body.synchronizeFixtures();
    return body;
  }

  /** Create a distance joint. */
  createDistanceJoint(bodyA, bodyB, anchorA, anchorB, options = {}) {
    if (this.joints.length >= MAX_JOINTS) return null;
    const joint = new DistanceJoint();
    joint.bodyA = bodyA;
    joint.bodyB = bodyB;
    joint.localAnchorA = bodyA.getLocalPoint(anchorA);
    joint.localAnchorB = bodyB.getLocalPoint(anchorB);
    joint.length = options.length ?? Vec2.dist(anchorA, anchorB);
    joint.frequencyHz = options.frequencyHz ?? 0;
    joint.dampingRatio = options.dampingRatio ?? 0;
    this.joints.push(joint);
    this.jointSolver.add(joint);
    return joint;
  }

  /** Remove a body from the world. */
  destroyBody(body) {
    const idx = this.bodies.indexOf(body);
    if (idx >= 0) {
      // Remove joints attached to this body
      this.joints = this.joints.filter(j => j.bodyA !== body && j.bodyB !== body);
      this.jointSolver.clear();
      for (const j of this.joints) this.jointSolver.add(j);
      this.bodies.splice(idx, 1);
      return true;
    }
    return false;
  }

  /** Remove a joint from the world. */
  destroyJoint(joint) {
    const idx = this.joints.indexOf(joint);
    if (idx >= 0) {
      this.joints.splice(idx, 1);
      this.jointSolver.clear();
      for (const j of this.joints) this.jointSolver.add(j);
      return true;
    }
    return false;
  }

  /** Ray cast against all bodies. Returns first hit. */
  rayCast(p1, p2, filter = () => true) {
    let bestFraction = 1;
    let bestBody = null;
    let bestNormal = null;
    for (const body of this.bodies) {
      if (!body.active || !filter(body)) continue;
      const hit = body.rayCast(p1, p2, bestFraction);
      if (hit && hit.fraction < bestFraction) {
        bestFraction = hit.fraction;
        bestBody = body;
        bestNormal = hit.normal;
      }
    }
    return bestBody ? { body: bestBody, fraction: bestFraction, normal: bestNormal } : null;
  }

  /** Query bodies at a point. */
  queryPoint(point) {
    const results = [];
    for (const body of this.bodies) {
      if (body.active && body.testPoint(point)) results.push(body);
    }
    return results;
  }

  /** Step the simulation. */
  step(dt) {
    const subDt = dt / SUB_STEPS;
    for (let i = 0; i < SUB_STEPS; i++) {
      this.stepSub(subDt);
    }
    this.stepCount++;
  }

  /** Single sub-step. */
  stepSub(dt) {
    // Apply gravity and damping
    for (const body of this.bodies) {
      if (body.type !== BODY_DYNAMIC || !body.awake) continue;
      body.linearVelocity.add(Vec2.scale(this.gravity, dt * body.gravityScale));
      body.linearVelocity.scale(1 - body.linearDamping * dt);
      body.angularVelocity *= 1 - body.angularDamping * dt;
      body.force.set(0, 0);
      body.torque = 0;
    }

    // Broad phase + narrow phase
    this.contactSolver.collide(this.bodies);

    // Initialize constraints
    this.contactSolver.initVelocityConstraints(dt);
    this.jointSolver.initVelocityConstraints(dt);

    // Warm start
    this.contactSolver.warmStart();
    this.jointSolver.warmStart();

    // Solve velocity constraints (multiple iterations)
    const velocityIterations = 8;
    for (let i = 0; i < velocityIterations; i++) {
      this.contactSolver.solveVelocityConstraints();
      this.jointSolver.solveVelocityConstraints();
    }

    // Integrate velocities
    for (const body of this.bodies) {
      if (body.type !== BODY_DYNAMIC || !body.awake) continue;
      body.position.add(Vec2.scale(body.linearVelocity, dt));
      body.angle += body.angularVelocity * dt;
      body.aabbDirty = true;
    }

    // Solve position constraints
    const positionIterations = 3;
    for (let i = 0; i < positionIterations; i++) {
      const contactCorrection = this.contactSolver.solvePositionConstraints();
      const jointCorrection = this.jointSolver.solvePositionConstraints();
      if (contactCorrection < 0.005 && jointCorrection < 0.005) break;
    }

    // Sleep check (simplified)
    for (const body of this.bodies) {
      if (body.type !== BODY_DYNAMIC || !body.awake) continue;
      const v2 = body.linearVelocity.len2();
      const w2 = body.angularVelocity * body.angularVelocity;
      if (v2 < 0.01 && w2 < 0.0001) {
        body.sleeping = true;
        body.awake = false;
        body.linearVelocity.set(0, 0);
        body.angularVelocity = 0;
      }
    }
  }

  /** Get all active bodies. */
  getBodies() { return this.bodies.filter(b => b.active); }

  /** Get all joints. */
  getJoints() { return this.joints; }

  /** Clear the world. */
  clear() {
    this.bodies = [];
    this.joints = [];
    this.contactSolver.clear();
    this.jointSolver.clear();
    this.stepCount = 0;
  }
}