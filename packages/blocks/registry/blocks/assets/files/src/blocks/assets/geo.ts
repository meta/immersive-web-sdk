/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Geometry helpers on top of the props core (rbox, lathe, rod, tube, ext, crease, paint, noise).
 * Everything returns a fresh BufferGeometry in metres; nothing touches the DOM.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from '@iwsdk/core';
import { crease, noise3, PI, TAU, type V3 } from './core.js';

export type V2 = [number, number];

// ------------------------------------------------------------------ parametric surfaces

export interface SurfaceOpts {
  /** u wraps around (column nu == column 0). */
  closedU?: boolean;
  /** v wraps around. */
  closedV?: boolean;
  /** Reverse the winding (normals point the other way). */
  flip?: boolean;
  /** Only emit the quad (i, j) when this returns true (for stripes / holes). */
  keep?: (i: number, j: number) => boolean;
}

/**
 * Grid surface from fn(u, v) -> [x, y, z] with u, v in [0, 1]. Smooth indexed
 * normals; the front side is du x dv (use `flip` to swap).
 */
export function surface(nu: number, nv: number, fn: (u: number, v: number) => V3, opts: SurfaceOpts = {}): BufferGeometry {
  const cu = opts.closedU ? nu : nu + 1;
  const cv = opts.closedV ? nv : nv + 1;
  const pos = new Float32Array(cu * cv * 3);
  for (let j = 0; j < cv; j++)
    for (let i = 0; i < cu; i++) {
      const p = fn(i / nu, j / nv);
      const o = (j * cu + i) * 3;
      pos[o] = p[0];
      pos[o + 1] = p[1];
      pos[o + 2] = p[2];
    }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (opts.keep && !opts.keep(i, j)) continue;
      const i2 = opts.closedU ? (i + 1) % cu : i + 1;
      const j2 = opts.closedV ? (j + 1) % cv : j + 1;
      const a = j * cu + i;
      const b = j * cu + i2;
      const c = j2 * cu + i;
      const d = j2 * cu + i2;
      if (opts.flip) idx.push(a, c, d, a, d, b);
      else idx.push(a, b, d, a, d, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ sweeps (tubes with varying section)

export interface SweepOpts {
  /** Samples along the path (default 24). */
  seg?: number;
  /** Points around the section (default 10). */
  radial?: number;
  /** End caps: flat discs (true), rounded domes ('round') or open (false). Per end with a tuple. Default true. */
  caps?: boolean | 'round' | [boolean | 'round', boolean | 'round'];
  /** Closed loop path (rings, wreaths). */
  closed?: boolean;
  /** Hint for the section's local +Y (keeps oval sections oriented). Default: the world axis least aligned with the start tangent. */
  up?: V3;
  /** Rotate the section around the path (radians, constant). */
  roll?: number;
  /** Section outline: unit polar function (angle -> [x, y]); default circle. */
  section?: (a: number) => V2;
  /** Path interpolation; 'linear' keeps sharp corners. Default 'centripetal'. */
  curve?: 'centripetal' | 'catmullrom' | 'linear';
}

/**
 * Tube along a path with a radius (or [rx, ry] oval) that may vary with t in [0, 1].
 * Rotation-minimising frames, so long handles and limbs do not twist.
 */
export function sweep(pts: V3[], radius: number | ((t: number) => number | V2), opts: SweepOpts = {}): BufferGeometry {
  const seg = opts.seg ?? 24;
  const radial = opts.radial ?? 10;
  const closed = !!opts.closed;
  const P: Vector3[] = [];
  const Tn: Vector3[] = [];
  if (opts.curve === 'linear') {
    // resample a polyline by length
    const raw = pts.map((p) => new Vector3(...p));
    if (closed) raw.push(raw[0].clone());
    const lens = [0];
    for (let i = 1; i < raw.length; i++) lens.push(lens[i - 1] + raw[i].distanceTo(raw[i - 1]));
    const L = lens[lens.length - 1];
    for (let k = 0; k <= seg; k++) {
      const s = (k / seg) * L;
      let i = 1;
      while (i < raw.length - 1 && lens[i] < s) i++;
      const t = (s - lens[i - 1]) / Math.max(1e-9, lens[i] - lens[i - 1]);
      P.push(raw[i - 1].clone().lerp(raw[i], Math.min(1, Math.max(0, t))));
      Tn.push(raw[i].clone().sub(raw[i - 1]).normalize());
    }
  } else {
    const curve = new CatmullRomCurve3(
      pts.map((p) => new Vector3(...p)),
      closed,
      opts.curve ?? 'centripetal',
    );
    for (let k = 0; k <= seg; k++) {
      const u = closed ? (k % seg) / seg : k / seg;
      P.push(curve.getPointAt(u));
      Tn.push(curve.getTangentAt(u).normalize());
    }
  }
  // rotation-minimising frames (double reflection)
  const N: Vector3[] = [];
  const Bn: Vector3[] = [];
  const t0 = Tn[0];
  let up = opts.up ? new Vector3(...opts.up) : null;
  if (!up || Math.abs(up.clone().normalize().dot(t0)) > 0.999) {
    const ax = Math.abs(t0.x);
    const ay = Math.abs(t0.y);
    const az = Math.abs(t0.z);
    up = ax <= ay && ax <= az ? new Vector3(1, 0, 0) : ay <= az ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
  }
  N.push(up.clone().sub(t0.clone().multiplyScalar(up.dot(t0))).normalize());
  Bn.push(new Vector3().crossVectors(t0, N[0]));
  const v1 = new Vector3();
  const v2 = new Vector3();
  for (let k = 1; k <= seg; k++) {
    v1.subVectors(P[k], P[k - 1]);
    const c1 = v1.dot(v1);
    let rL: Vector3;
    let tL: Vector3;
    if (c1 < 1e-14) {
      rL = N[k - 1].clone();
      tL = Tn[k - 1].clone();
    } else {
      rL = N[k - 1].clone().sub(v1.clone().multiplyScalar((2 / c1) * v1.dot(N[k - 1])));
      tL = Tn[k - 1].clone().sub(v1.clone().multiplyScalar((2 / c1) * v1.dot(Tn[k - 1])));
    }
    v2.subVectors(Tn[k], tL);
    const c2 = v2.dot(v2);
    const r = c2 < 1e-14 ? rL : rL.sub(v2.clone().multiplyScalar((2 / c2) * v2.dot(rL)));
    r.sub(Tn[k].clone().multiplyScalar(r.dot(Tn[k]))).normalize();
    N.push(r);
    Bn.push(new Vector3().crossVectors(Tn[k], r));
  }
  const roll = opts.roll ?? 0;
  const sec = opts.section ?? ((a: number): V2 => [Math.cos(a), Math.sin(a)]);
  const rad = (t: number): V2 => {
    const r = typeof radius === 'number' ? radius : radius(t);
    return typeof r === 'number' ? [r, r] : r;
  };
  const pos: number[] = [];
  const idx: number[] = [];
  const rings = closed ? seg : seg + 1;
  const ringPt = (k: number, j: number, scale = 1, along = 0): void => {
    const [rx, ry] = rad(k / seg);
    const [sx, sy] = sec((j / radial) * TAU + roll);
    const x = sx * rx * scale;
    const y = sy * ry * scale;
    pos.push(
      P[k].x + N[k].x * x + Bn[k].x * y + Tn[k].x * along,
      P[k].y + N[k].y * x + Bn[k].y * y + Tn[k].y * along,
      P[k].z + N[k].z * x + Bn[k].z * y + Tn[k].z * along,
    );
  };
  for (let k = 0; k < rings; k++) for (let j = 0; j < radial; j++) ringPt(k, j);
  for (let k = 0; k < seg; k++) {
    const k2 = closed ? (k + 1) % rings : k + 1;
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      const a = k * radial + j;
      const b = k * radial + j2;
      const c = k2 * radial + j;
      const d = k2 * radial + j2;
      idx.push(a, b, d, a, d, c);
    }
  }
  if (!closed) {
    const caps = opts.caps ?? true;
    const capA = Array.isArray(caps) ? caps[0] : caps;
    const capB = Array.isArray(caps) ? caps[1] : caps;
    const addCap = (k: number, kind: boolean | 'round', dir: 1 | -1): void => {
      if (!kind) return;
      const [rx, ry] = rad(k / seg);
      if (kind === 'round') {
        const steps = 3;
        let prev = k * radial;
        for (let q = 1; q <= steps; q++) {
          const ang = (q / (steps + 1)) * (PI / 2);
          const start = pos.length / 3;
          for (let j = 0; j < radial; j++) ringPt(k, j, Math.cos(ang), dir * Math.sin(ang) * Math.min(rx, ry));
          for (let j = 0; j < radial; j++) {
            const j2 = (j + 1) % radial;
            if (dir > 0) idx.push(prev + j, prev + j2, start + j2, prev + j, start + j2, start + j);
            else idx.push(prev + j, start + j, start + j2, prev + j, start + j2, prev + j2);
          }
          prev = start;
        }
        const apex = pos.length / 3;
        const tip = P[k].clone().add(Tn[k].clone().multiplyScalar(dir * Math.min(rx, ry)));
        pos.push(tip.x, tip.y, tip.z);
        for (let j = 0; j < radial; j++) {
          const j2 = (j + 1) % radial;
          if (dir > 0) idx.push(prev + j, prev + j2, apex);
          else idx.push(prev + j, apex, prev + j2);
        }
        return;
      }
      const start = pos.length / 3;
      for (let j = 0; j < radial; j++) ringPt(k, j);
      const centre = pos.length / 3;
      pos.push(P[k].x, P[k].y, P[k].z);
      for (let j = 0; j < radial; j++) {
        const j2 = (j + 1) % radial;
        if (dir > 0) idx.push(start + j, start + j2, centre);
        else idx.push(start + j, centre, start + j2);
      }
    };
    addCap(0, capA, -1);
    addCap(seg, capB, 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ simple solids

/** Sphere centred at the origin. */
export function sphere(r: number, w = 16, h = 12): BufferGeometry {
  const g = new SphereGeometry(r, w, h);
  g.deleteAttribute('uv');
  return g;
}

export function ellipsoid(rx: number, ry: number, rz: number, w = 16, h = 12): BufferGeometry {
  const g = sphere(1, w, h);
  g.scale(rx, ry, rz);
  return g;
}

/** Torus in the XY plane (ring axis = Z). */
export function torus(R: number, r: number, radial = 8, tubular = 24, arc = TAU): BufferGeometry {
  const g = new TorusGeometry(R, r, radial, tubular, arc);
  g.deleteAttribute('uv');
  return g;
}

/** Disc facing +Y. */
export function disc(r: number, seg = 24): BufferGeometry {
  const g = new CircleGeometry(r, seg);
  g.deleteAttribute('uv');
  g.rotateX(-PI / 2);
  return g;
}

/** Cylinder (or frustum) standing on y = 0. */
export function cyl(r: number, h: number, seg = 16, rTop = r): BufferGeometry {
  const g = new CylinderGeometry(rTop, r, h, seg, 1);
  g.deleteAttribute('uv');
  g.translate(0, h / 2, 0);
  return g;
}

/** Seeded noise blob (rock, cotton wad, ice-cream scoop, cloud). `smoothDeg` 0 = faceted. */
export function blob(r: number | V3, opts: { seed?: number; amp?: number; freq?: number; detail?: number; smoothDeg?: number; squash?: number } = {}): BufferGeometry {
  const { seed = 1, amp = 0.18, freq = 1.7, detail = 2, smoothDeg = 0 } = opts;
  const g = new IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const v = new Vector3();
  const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = noise3(v.x * freq + 11, v.y * freq + 7, v.z * freq + 3, seed) * 0.65 + noise3(v.x * freq * 2.3, v.y * freq * 2.3, v.z * freq * 2.3, seed + 5) * 0.35;
    const d = 1 + amp * (n * 2 - 1);
    let y = v.y * d * ry;
    if (opts.squash && y < 0) y *= opts.squash;
    p.setXYZ(i, v.x * d * rx, y, v.z * d * rz);
  }
  return crease(g, smoothDeg);
}

// ------------------------------------------------------------------ rounded box with subdivisions

/**
 * Rounded box like core.rbox, but with extra subdivisions along each axis, so
 * vertex colours (grain, AO) and deformations have vertices to work with.
 */
export function rboxN(w: number, h: number, d: number, r: number, nx = 1, ny = 1, nz = 1): BufferGeometry {
  const R = Math.max(1e-4, Math.min(r, Math.min(w, h, d) / 2 - 1e-4));
  const sx = nx + 2;
  const sy = ny + 2;
  const sz = nz + 2;
  const g = new BoxGeometry(1, 1, 1, sx, sy, sz);
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const remap = (v: number, segs: number, half: number) => {
    const k = Math.round((v + 0.5) * segs);
    if (k <= 0) return -half;
    if (k >= segs) return half;
    const inner = half - R;
    return -inner + ((k - 1) / (segs - 2)) * 2 * inner;
  };
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = remap(p.getX(i), sx, hx);
    const y = remap(p.getY(i), sy, hy);
    const z = remap(p.getZ(i), sz, hz);
    const cx = Math.max(-(hx - R), Math.min(hx - R, x));
    const cy = Math.max(-(hy - R), Math.min(hy - R, y));
    const cz = Math.max(-(hz - R), Math.min(hz - R, z));
    v.set(x - cx, y - cy, z - cz);
    if (v.lengthSq() < 1e-12) v.set(n.getX(i), n.getY(i), n.getZ(i));
    v.normalize();
    p.setXYZ(i, cx + v.x * R, cy + v.y * R, cz + v.z * R);
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/**
 * Cheap chamfered box (28 triangles): an octagonal prism along its longest axis,
 * flat-shaded so the chamfers catch the light like rounded edges. Centred. For
 * slats, ticks, small trim and anything repeated many times.
 */
export function cbox(w: number, h: number, d: number, c?: number): BufferGeometry {
  const dims = [w, h, d];
  const ax = dims.indexOf(Math.max(w, h, d));
  const a = (ax + 1) % 3;
  const bAx = (ax + 2) % 3;
  const ha = dims[a] / 2;
  const hb = dims[bAx] / 2;
  const L = dims[ax] / 2;
  const cc = Math.min(c ?? Math.min(ha, hb) * 0.35, ha * 0.9, hb * 0.9);
  const ring: V2[] = [
    [ha, hb - cc], [ha - cc, hb], [-ha + cc, hb], [-ha, hb - cc],
    [-ha, -hb + cc], [-ha + cc, -hb], [ha - cc, -hb], [ha, -hb + cc],
  ];
  const P = (s: number, p: V2): number[] => {
    const v = [0, 0, 0];
    v[ax] = s * L;
    v[a] = p[0];
    v[bAx] = p[1];
    return v;
  };
  const pos: number[] = [];
  for (let i = 0; i < 8; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % 8];
    pos.push(...P(-1, p0), ...P(1, p0), ...P(1, p1), ...P(-1, p0), ...P(1, p1), ...P(-1, p1));
  }
  for (let i = 1; i < 7; i++) {
    pos.push(...P(1, ring[0]), ...P(1, ring[i + 1]), ...P(1, ring[i]));
    pos.push(...P(-1, ring[0]), ...P(-1, ring[i]), ...P(-1, ring[i + 1]));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  // the winding depends on the axis order; make the normals point outward
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  for (let t = 0; t < p.count; t += 3) {
    const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3;
    const cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
    const cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
    if (cx * n.getX(t) + cy * n.getY(t) + cz * n.getZ(t) < 0) {
      for (const k of [0, 1, 2]) n.setXYZ(t + k, -n.getX(t + k), -n.getY(t + k), -n.getZ(t + k));
      const x1 = p.getX(t + 1);
      const y1 = p.getY(t + 1);
      const z1 = p.getZ(t + 1);
      p.setXYZ(t + 1, p.getX(t + 2), p.getY(t + 2), p.getZ(t + 2));
      p.setXYZ(t + 2, x1, y1, z1);
    }
  }
  return g;
}

// ------------------------------------------------------------------ 2D paths and shapes

/**
 * Smooth a 2D polyline with centripetal Catmull-Rom. A third value of 1 marks a
 * hard corner (the curve is split there). `n` samples per segment.
 */
export function smoothPath(pts: ([number, number] | [number, number, number])[], n = 6): V2[] {
  const out: V2[] = [];
  const runs: V2[][] = [];
  let run: V2[] = [];
  pts.forEach((p, i) => {
    run.push([p[0], p[1]]);
    if ((p[2] === 1 && i > 0 && i < pts.length - 1) || i === pts.length - 1) {
      runs.push(run);
      run = [[p[0], p[1]]];
    }
  });
  for (const r of runs) {
    if (r.length < 3) {
      for (const q of r) if (!out.length || out[out.length - 1][0] !== q[0] || out[out.length - 1][1] !== q[1]) out.push(q);
      continue;
    }
    const curve = new CatmullRomCurve3(
      r.map(([x, y]) => new Vector3(x, y, 0)),
      false,
      'centripetal',
    );
    const m = (r.length - 1) * n;
    for (let k = 0; k <= m; k++) {
      const q = curve.getPoint(k / m);
      if (k === 0 && out.length) continue;
      out.push([q.x, q.y]);
    }
  }
  return out;
}

/** Points on a circular arc. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 8): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

/** Polygon shape with rounded corners (radius per corner or one for all). */
export function roundShape(pts: V2[], radius: number | number[], steps = 4): Shape {
  const s = new Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const r = Array.isArray(radius) ? radius[i] ?? 0 : radius;
    const d1 = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]);
    const d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const rr = Math.min(r, d1 * 0.45, d2 * 0.45);
    const a: V2 = [p1[0] + ((p0[0] - p1[0]) / d1) * rr, p1[1] + ((p0[1] - p1[1]) / d1) * rr];
    const b: V2 = [p1[0] + ((p2[0] - p1[0]) / d2) * rr, p1[1] + ((p2[1] - p1[1]) / d2) * rr];
    if (i === 0) s.moveTo(a[0], a[1]);
    else s.lineTo(a[0], a[1]);
    if (rr > 1e-6) {
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const x = (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * p1[0] + t * t * b[0];
        const y = (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * p1[1] + t * t * b[1];
        s.lineTo(x, y);
      }
    }
  }
  s.closePath();
  return s;
}

/**
 * Extrude a shape along Z (centred on z = 0) with a soft bevel, optionally
 * reshaping vertices before normals are creased (`warp` gets and edits each
 * position; use it to taper blades or bend plates).
 */
export function extrude(
  shape: Shape,
  depth: number,
  opts: { bevel?: number; bevelSegs?: number; curveSegs?: number; deg?: number; warp?: (v: Vector3) => void; steps?: number } = {},
): BufferGeometry {
  const bevel = opts.bevel ?? Math.min(0.004, depth * 0.3);
  const g = new ExtrudeGeometry(shape, {
    depth,
    steps: opts.steps ?? 1,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: opts.bevelSegs ?? 2,
    curveSegments: opts.curveSegs ?? 10,
  });
  g.translate(0, 0, -depth / 2);
  if (opts.warp) {
    const p = g.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      opts.warp(v);
      p.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return crease(g, opts.deg ?? 40);
}

// ------------------------------------------------------------------ paths

/** Hanging cable points between a and b (parabolic sag, metres at the middle). */
export function catenary(a: V3, b: V3, sag: number, n = 16): V3[] {
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** Helix points along +Y. */
export function helix(r: number, len: number, turns: number, n = 0): V3[] {
  const steps = n || Math.max(8, Math.round(turns * 16));
  const out: V3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * TAU;
    out.push([Math.cos(a) * r, t * len, Math.sin(a) * r]);
  }
  return out;
}

// ------------------------------------------------------------------ deformers and utilities

/** Edit every vertex position; normals are recomputed (smooth for indexed, flat otherwise) unless keepNormals. */
export function deform(g: BufferGeometry, fn: (v: Vector3) => void, keepNormals = false): BufferGeometry {
  const p = g.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    fn(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  if (!keepNormals) g.computeVertexNormals();
  return g;
}

/** Mirrored copy across a plane through the origin (x, y or z), winding fixed. */
export function mirror(g: BufferGeometry, axis: 'x' | 'y' | 'z' = 'x'): BufferGeometry {
  const m = g.clone();
  const s = axis === 'x' ? [-1, 1, 1] : axis === 'y' ? [1, -1, 1] : [1, 1, -1];
  m.scale(s[0], s[1], s[2]);
  const idx = m.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, a);
    }
  } else {
    for (const name of Object.keys(m.attributes)) {
      const at = m.getAttribute(name) as BufferAttribute;
      const k = at.itemSize;
      for (let i = 0; i < at.count; i += 3)
        for (let c = 0; c < k; c++) {
          const t = at.array[(i + 1) * k + c];
          (at.array as Float32Array)[(i + 1) * k + c] = at.array[(i + 2) * k + c];
          (at.array as Float32Array)[(i + 2) * k + c] = t;
        }
    }
  }
  return m;
}

/** Vertex-colour wood grain (a multiplier) along an axis: streaks plus darker ends. */
export function grain(g: BufferGeometry, opts: { axis?: 'x' | 'y' | 'z'; scale?: number; strength?: number; seed?: number; ends?: [number, number] } = {}): BufferGeometry {
  const { axis = 'x', scale = 30, strength = 0.16, seed = 3 } = opts;
  const p = g.getAttribute('position');
  let c = g.getAttribute('color') as BufferAttribute | undefined;
  if (!c) {
    c = new BufferAttribute(new Float32Array(p.count * 3).fill(1), 3);
    g.setAttribute('color', c);
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const along = axis === 'x' ? x : axis === 'y' ? y : z;
    const a = axis === 'x' ? y : x;
    const b = axis === 'z' ? y : z;
    const n = noise3(a * scale, b * scale, along * scale * 0.08, seed);
    const streak = Math.sin((a + b) * scale * 2 + n * 4) * 0.5 + 0.5;
    let f = 1 - strength * (0.55 * streak + 0.45 * n);
    if (opts.ends) {
      const [lo, hi] = opts.ends;
      const e = Math.min(Math.abs(along - lo), Math.abs(hi - along));
      f *= 1 - 0.18 * Math.max(0, 1 - e / 0.01);
    }
    c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f);
  }
  return g;
}

/** Flat-shaded copy (faceted low-poly look). */
export function faceted(g: BufferGeometry): BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  n.computeVertexNormals();
  return n;
}

/** Lathe from control points with corner flags (smoothed), around +Y. */
export function profilePts(pts: ([number, number] | [number, number, number])[], n = 5): V2[] {
  return smoothPath(pts, n);
}
