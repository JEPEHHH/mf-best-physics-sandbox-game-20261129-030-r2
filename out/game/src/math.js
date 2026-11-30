// Vector, matrix and geometry helpers. Pure functions, no allocations in hot paths when reused.

/** 2D vector type. */
export class Vec2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  /** Copy this vector. */
  copy() { return new Vec2(this.x, this.y); }

  /** Set components. */
  set(x, y) { this.x = x; this.y = y; return this; }

  /** Add another vector. */
  add(v) { this.x += v.x; this.y += v.y; return this; }
  /** Add two vectors into a new one. */
  static add(a, b) { return new Vec2(a.x + b.x, a.y + b.y); }

  /** Subtract another vector. */
  sub(v) { this.x -= v.x; this.y -= v.y; return this; }
  static sub(a, b) { return new Vec2(a.x - b.x, a.y - b.y); }

  /** Scale by a scalar. */
  scale(s) { this.x *= s; this.y *= s; return this; }
  static scale(v, s) { return new Vec2(v.x * s, v.y * s); }

  /** Dot product. */
  dot(v) { return this.x * v.x + this.y * v.y; }
  static dot(a, b) { return a.x * b.x + a.y * b.y; }

  /** Cross product (2D -> scalar). */
  cross(v) { return this.x * v.y - this.y * v.x; }
  static cross(a, b) { return a.x * b.y - a.y * b.x; }
  /** Cross scalar * vector (scalar * v). */
  static crossScalar(s, v) { return new Vec2(-s * v.y, s * v.x); }
  /** Cross vector * scalar (v * scalar). */
  static crossVecScalar(v, s) { return new Vec2(s * v.y, -s * v.x); }

  /** Length. */
  len() { return Math.hypot(this.x, this.y); }
  /** Squared length. */
  len2() { return this.x * this.x + this.y * this.y; }

  /** Normalize in place (returns this). */
  normalize() {
    const l = this.len();
    if (l > 0) { this.x /= l; this.y /= l; }
    return this;
  }
  static normalize(v) {
    const l = v.len();
    return l > 0 ? new Vec2(v.x / l, v.y / l) : new Vec2(0, 0);
  }

  /** Rotate by angle (radians). */
  rotate(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const x = this.x * c - this.y * s;
    const y = this.x * s + this.y * c;
    this.x = x; this.y = y; return this;
  }
  static rotate(v, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return new Vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  /** Negate. */
  neg() { this.x = -this.x; this.y = -this.y; return this; }
  static neg(v) { return new Vec2(-v.x, -v.y); }

  /** Distance to another vector. */
  dist(v) { return Math.hypot(this.x - v.x, this.y - v.y); }
  static dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  /** Clamp length. */
  clamp(maxLen) {
    const l = this.len();
    if (l > maxLen) this.scale(maxLen / l);
    return this;
  }

  /** Linear interpolation. */
  lerp(v, t) {
    this.x += (v.x - this.x) * t;
    this.y += (v.y - this.y) * t;
    return this;
  }
  static lerp(a, b, t) {
    return new Vec2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  }

  /** Equality (exact). */
  equals(v) { return this.x === v.x && this.y === v.y; }
}

/** 2x2 matrix for rotation. */
export class Mat22 {
  constructor(a = 1, b = 0, c = 0, d = 1) {
    this.a = a; this.b = b; this.c = c; this.d = d;
  }

  static identity() { return new Mat22(1, 0, 0, 1); }
  static rotation(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return new Mat22(c, -s, s, c);
  }

  /** Multiply matrix * vector. */
  mulVec(v) { return new Vec2(this.a * v.x + this.b * v.y, this.c * v.x + this.d * v.y); }
  /** Multiply vector * matrix (transpose). */
  mulVecT(v) { return new Vec2(this.a * v.x + this.c * v.y, this.b * v.x + this.d * v.y); }

  /** Multiply two matrices. */
  mul(m) {
    return new Mat22(
      this.a * m.a + this.b * m.c,
      this.a * m.b + this.b * m.d,
      this.c * m.a + this.d * m.c,
      this.c * m.b + this.d * m.d,
    );
  }

  /** Transpose. */
  transpose() { return new Mat22(this.a, this.c, this.b, this.d); }

  /** Set from angle. */
  setAngle(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    this.a = c; this.b = -s; this.c = s; this.d = c; return this;
  }

  /** Invert (for rotation matrices, transpose). */
  invert() { return new Mat22(this.a, this.c, this.b, this.d); }
}

/** Transform: position + rotation. */
export class Transform {
  constructor(p = new Vec2(), q = new Mat22()) {
    this.p = p;
    this.q = q;
  }

  static identity() { return new Transform(new Vec2(), Mat22.identity()); }

  /** Multiply transform * vector (local to world). */
  mulVec(v) { return this.q.mulVec(v).add(this.p); }
  /** Multiply vector * transform (world to local). */
  mulVecT(v) { return this.q.mulVecT(v.sub(this.p)); }

  /** Set from position and angle. */
  set(pos, angle) { this.p.set(pos.x, pos.y); this.q.setAngle(angle); return this; }
}

/** Axis-aligned bounding box. */
export class AABB {
  constructor(lower = new Vec2(), upper = new Vec2()) {
    this.lower = lower;
    this.upper = upper;
  }

  /** Test if this AABB contains a point. */
  contains(v) {
    return v.x >= this.lower.x && v.x <= this.upper.x && v.y >= this.lower.y && v.y <= this.upper.y;
  }

  /** Test if two AABBs overlap. */
  static testOverlap(a, b) {
    return a.lower.x <= b.upper.x && a.upper.x >= b.lower.x && a.lower.y <= b.upper.y && a.upper.y >= b.lower.y;
  }

  /** Extend to include a point. */
  include(v) {
    if (v.x < this.lower.x) this.lower.x = v.x;
    if (v.y < this.lower.y) this.lower.y = v.y;
    if (v.x > this.upper.x) this.upper.x = v.x;
    if (v.y > this.upper.y) this.upper.y = v.y;
    return this;
  }

  /** Get centre. */
  center() { return new Vec2((this.lower.x + this.upper.x) * 0.5, (this.lower.y + this.upper.y) * 0.5); }
  /** Get extents (half-widths). */
  extents() { return new Vec2((this.upper.x - this.lower.x) * 0.5, (this.upper.y - this.lower.y) * 0.5); }
}

/** Random number generator (mulberry32) for deterministic screenshots. */
export class Random {
  constructor(state) { this.state = state; }
  /** Next random float in [0, 1). */
  next() {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Next random int in [0, max). */
  nextInt(max) { return Math.floor(this.next() * max); }
  /** Next random float in [min, max). */
  nextFloat(min, max) { return min + this.next() * (max - min); }
  /** Next random boolean. */
  nextBool() { return this.next() < 0.5; }
}

/** Geometry helpers. */
export const Geometry = {
  /** Circle-circle overlap test. */
  circleCircle(c1, r1, c2, r2) {
    const dx = c2.x - c1.x, dy = c2.y - c1.y;
    const dist2 = dx * dx + dy * dy;
    const r = r1 + r2;
    if (dist2 >= r * r) return null;
    const dist = Math.sqrt(dist2);
    if (dist === 0) return { normal: new Vec2(1, 0), depth: r1 };
    return { normal: new Vec2(dx / dist, dy / dist), depth: r - dist };
  },

  /** Polygon-circle overlap test (SAT). */
  polygonCircle(poly, circle, radius) {
    let minDepth = Infinity;
    let bestNormal = new Vec2();
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const edge = Vec2.sub(b, a);
      const normal = new Vec2(-edge.y, edge.x).normalize();
      const cProj = normal.dot(circle);
      const rProj = radius;
      let minP = Infinity, maxP = -Infinity;
      for (const v of poly) {
        const p = normal.dot(v);
        if (p < minP) minP = p;
        if (p > maxP) maxP = p;
      }
      if (cProj + rProj < minP || cProj - rProj > maxP) return null;
      const depth = Math.min(maxP - (cProj - rProj), (cProj + rProj) - minP);
      if (depth < minDepth) {
        minDepth = depth;
        bestNormal.set(normal.x, normal.y);
      }
    }
    if (this.pointInPolygon(circle, poly)) {
      return { normal: bestNormal, depth: minDepth };
    }
    let closestDist2 = Infinity;
    let closestNormal = new Vec2();
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ab = Vec2.sub(b, a);
      const t = Math.max(0, Math.min(1, Vec2.sub(circle, a).dot(ab) / ab.len2()));
      const closest = Vec2.add(a, Vec2.scale(ab, t));
      const d2 = Vec2.sub(closest, circle).len2();
      if (d2 < closestDist2) {
        closestDist2 = d2;
        const nrm = Vec2.sub(circle, closest).normalize();
        closestNormal.set(nrm.x, nrm.y);
      }
    }
    if (closestDist2 >= radius * radius) return null;
    return { normal: closestNormal, depth: radius - Math.sqrt(closestDist2) };
  },

  /** Polygon-polygon overlap test (SAT). */
  polygonPolygon(polyA, polyB) {
    let minDepth = Infinity;
    let bestNormal = new Vec2();
    const polys = [polyA, polyB];
    for (let pi = 0; pi < 2; pi++) {
      const poly = polys[pi];
      const other = polys[1 - pi];
      for (let i = 0, n = poly.length; i < n; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % n];
        const edge = Vec2.sub(b, a);
        const normal = new Vec2(-edge.y, edge.x).normalize();
        let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
        for (const v of polyA) { const p = normal.dot(v); if (p < minA) minA = p; if (p > maxA) maxA = p; }
        for (const v of polyB) { const p = normal.dot(v); if (p < minB) minB = p; if (p > maxB) maxB = p; }
        if (maxA < minB || maxB < minA) return null;
        const depth = Math.min(maxA - minB, maxB - minA);
        if (depth < minDepth) {
          minDepth = depth;
          bestNormal.set(normal.x, normal.y);
        }
      }
    }
    return { normal: bestNormal, depth: minDepth };
  },

  /** Point in convex polygon test. */
  pointInPolygon(p, poly) {
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      if (Vec2.sub(b, a).cross(Vec2.sub(p, a)) < 0) return false;
    }
    return true;
  },

  /** Closest point on segment to point. */
  closestPointOnSegment(a, b, p) {
    const ab = Vec2.sub(b, a);
    const t = Math.max(0, Math.min(1, Vec2.sub(p, a).dot(ab) / ab.len2()));
    return Vec2.add(a, Vec2.scale(ab, t));
  },

  /** Moment of inertia for a polygon (mass * I). */
  polygonInertia(poly, mass) {
    let sum1 = 0, sum2 = 0;
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const cross = a.cross(b);
      const dot = a.dot(a) + a.dot(b) + b.dot(b);
      sum1 += cross * dot;
      sum2 += cross;
    }
    return mass * sum1 / (6 * sum2);
  },

  /** Polygon area. */
  polygonArea(poly) {
    let area = 0;
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      area += a.cross(b);
    }
    return area * 0.5;
  },

  /** Polygon centroid. */
  polygonCentroid(poly) {
    let cx = 0, cy = 0;
    let area = 0;
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const cross = a.cross(b);
      cx += (a.x + b.x) * cross;
      cy += (a.y + b.y) * cross;
      area += cross;
    }
    area *= 0.5;
    if (area === 0) return new Vec2();
    const inv = 1 / (6 * area);
    return new Vec2(cx * inv, cy * inv);
  },

  /** Regular polygon vertices (centred at origin, radius 1). */
  regularPolygon(sides) {
    const verts = [];
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2 - Math.PI / 2;
      verts.push(new Vec2(Math.cos(angle), Math.sin(angle)));
    }
    return verts;
  },

  /** Scale polygon vertices. */
  scalePolygon(poly, sx, sy = sx) {
    return poly.map(v => new Vec2(v.x * sx, v.y * sy));
  },
};