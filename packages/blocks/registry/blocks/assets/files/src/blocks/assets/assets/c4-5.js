/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Color, Shape } from "@iwsdk/core";
import { gripRot } from "../builder.js";
import { crease, lathe, merge, noise3, paint, PI, polyShape, rbox, rod, starShape, TAU } from "../core.js";
import { blob, cbox, cyl, deform, ellipsoid, extrude, grain, mirror, rboxN, sphere, surface, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { button, knob, lamp } from "../parts/controls.js";
import { vessel } from "../parts/vessel.js";
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
function mixHex(a, b, t) {
  return new Color(a).lerp(new Color(b), clamp01(t));
}
function ramp(t, stops) {
  const n = stops.length - 1;
  const x = clamp01(t) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return mixHex(stops[i], stops[i + 1], x - i);
}
const scale = (c, f) => new Color(c).multiplyScalar(f);
const col = (g, hex) => paint(g, () => hex);
function vis(root, name, v) {
  const p = root.getObjectByName(name);
  if (p) p.visible = v;
}
function show(root, name, v) {
  const p = root.getObjectByName(name);
  if (!p) return;
  p.visible = v;
  p.scale.setScalar(v ? 1 : 1e-5);
}
function plume(b, base, h, r, seed, n = 5) {
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const rr = r * (0.35 + 1.25 * Math.pow(t, 0.8));
    const x = base[0] + Math.sin(t * 2.6 + seed) * r * 1.4 * t;
    const z = base[2] + Math.cos(t * 2.2 + seed * 1.7) * r * 0.9 * t;
    b.add(blob([rr * 1.2, rr * 0.9, rr * 1.05], { seed: seed * 7 + i, amp: 0.25, freq: 1.3, detail: 2, smoothDeg: 85 }), "steam", { p: [x, base[1] + rr * 0.5 + t * h, z] });
  }
}
function recolor(root, name, look) {
  root.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function repaint(root, name, fn) {
  root.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (!m.isMesh) return;
    const tok = m.material.userData?.token;
    if (!tok || !tok.startsWith("vc.")) return;
    paint(m.geometry, fn);
    m.geometry.getAttribute("color").needsUpdate = true;
  });
}
function st(o, key, v) {
  var _a;
  const s = (_a = o.userData).states ?? (_a.states = {});
  s[key] = v;
  return s;
}
function table(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + (y1 - y0) * (x - x0) / Math.max(1e-9, x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}
function squarify(g, rx, rz, p = 6) {
  return deform(
    g,
    (v) => {
      const a = Math.atan2(v.z, v.x);
      const rr = Math.hypot(v.x, v.z);
      const k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)), p), 1 / p);
      v.x = Math.cos(a) * rr * k * rx;
      v.z = Math.sin(a) * rr * k * rz;
    },
    true
  );
}
function shell(outer, wall, floor, seg, lip = 0) {
  const pts = [[0, outer[0][1]], ...outer];
  const top = outer[outer.length - 1];
  pts.push([top[0] - wall * 0.5, top[1] + lip]);
  for (let i = outer.length - 1; i >= 0; i--) {
    const [r, y] = outer[i];
    if (y <= floor + 1e-6) break;
    pts.push([Math.max(0, r - wall), y]);
  }
  const ys = outer.map(([r, y]) => [y, r]);
  pts.push([Math.max(0, table(ys, floor) - wall), floor]);
  pts.push([0, floor]);
  return lathe(pts, seg, 0);
}
function slab(rx, rz, h, f, o = {}) {
  const rings = o.rings ?? 6;
  const pts = [[0, 0]];
  for (let i = 1; i <= rings; i++) pts.push([0.94 * Math.sqrt(i / rings), 0]);
  pts.push([1, h * 0.18], [1.015, h * 0.5], [1, h * 0.82]);
  const dome = o.dome ?? 0;
  for (let i = rings; i >= 1; i--) {
    const r = 0.94 * Math.sqrt(i / rings);
    pts.push([r, h * (1 + dome * (1 - r * r))]);
  }
  pts.push([0, h * (1 + dome)]);
  const g = lathe(pts, o.seg ?? 40, 0);
  deform(
    g,
    (v) => {
      const a = Math.atan2(v.z, v.x);
      const k = f(a);
      if (o.thin) v.y *= 1 - o.thin * sm(0.5, 1.02, Math.hypot(v.x, v.z));
      v.x *= rx * k;
      v.z *= rz * k;
    },
    true
  );
  return crease(g, 60);
}
function gridSlab(rx, rz, h, f, o = {}) {
  const n = o.n ?? 20;
  const dome = o.dome ?? 0;
  const g = rboxN(2, 1, 2, 0.3, n, 2, n);
  deform(
    g,
    (v) => {
      const x = clamp01((v.x + 1) / 2) * 2 - 1;
      const z = clamp01((v.z + 1) / 2) * 2 - 1;
      const u = x * Math.sqrt(1 - z * z / 2);
      const w = z * Math.sqrt(1 - x * x / 2);
      const k = f(Math.atan2(w, u));
      const rn = Math.min(1, Math.hypot(u, w));
      const y = v.y + 0.5;
      v.set(u * rx * k, y * h * (y > 0.5 ? 1 + dome * (1 - rn * rn) : 1), w * rz * k);
    },
    true
  );
  return crease(g, 60);
}
function slabR(x, z, rx, rz, f) {
  const ux = x / rx;
  const uz = z / rz;
  return Math.hypot(ux, uz) / f(Math.atan2(uz, ux));
}
const grillMask = (u, w = 0.022, frac = 0.24) => {
  const f = (u / w % 1 + 1) % 1;
  return f < frac ? 1 : 0;
};
const COOK = {
  sausage: [15180444, 14190442, 12148794, 9059358, 2890258],
  steak: [11872822, 10239534, 7354399, 5122583, 3350543],
  fat: [15918296, 15519914, 14065762, 9395248, 2759698],
  poultry: [15846838, 15250036, 13138994, 8143384, 2497040],
  fish: [15892572, 16033928, 15249532, 11037242, 2759698],
  bacon: [12992586, 11553334, 9189922, 5907988, 1971214],
  baconFat: [15916242, 15648932, 14195288, 10117682, 2759698],
  shrimp: [10268075, 15764072, 15496272, 10504234, 2759186],
  fries: [16244874, 15977566, 15248446, 12088360, 4860436],
  nugget: [15784096, 15252326, 13997120, 10115618, 3021840],
  veg: [16777215, 16052456, 14207152, 9075296, 2761760]
};
const eggR = (t, R) => R * 2 * Math.sqrt(Math.max(0, t * (1 - t))) * (1 - 0.12 * (2 * t - 1));
function eggHalf(H, R, o) {
  const n = 16;
  const prof = [];
  for (let i = 0; i <= n; i++) prof.push([eggR(i / n, R), i / n * H]);
  const curved = lathe(prof, o.seg ?? 14, 0, PI / 2, PI);
  col(curved, o.outside);
  const yc = 0.43;
  const yr = 0.27;
  const face = surface(12, n, (u, v) => {
    const r = eggR(v, R);
    const x = (2 * u - 1) * r;
    return [x, v * H, R * 0.04 * (1 - (2 * u - 1) ** 2) * Math.sin(PI * v)];
  });
  paint(face, (x, y) => scale(o.white, 0.96 + 0.04 * sm(1, 0.3, Math.hypot(x / R, 2 * y / H - 1))));
  const yolkG = ellipsoid(R * 0.56, yr * H, R * 0.3, 16, 12);
  paint(yolkG, (x, y, z) => {
    const d = Math.hypot(x / (R * 0.56), y / (yr * H));
    const c = o.yolkCore !== void 0 ? mixHex(o.yolkCore, o.yolk, sm(0.35, 0.8, d)) : new Color(o.yolk);
    return c.multiplyScalar(0.97 + 0.05 * noise3(x * 500, y * 500, z * 500, 4));
  });
  yolkG.translate(0, yc * H, -R * 0.12);
  const g = merge([curved, face, yolkG], true);
  g.rotateX(-PI / 2);
  g.translate(0, R, H * 0.5);
  return g;
}
const HOTDOG = ["hotDog", "sausage", "bun"];
const SAUS_L = 0.15;
const SAUS_R = 0.0115;
function sausageGeo() {
  const pts = [];
  const L = SAUS_L - 2 * SAUS_R;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push([-L / 2 + L * t, 0, -4e-3 * Math.sin(PI * t)]);
  }
  return sweep(pts, (t) => SAUS_R * (1 - 0.05 * Math.pow(Math.abs(2 * t - 1), 3)) * (1 - 0.28 * sm(0.93, 1, Math.abs(2 * t - 1))), { seg: 40, radial: 14, caps: "round" });
}
const sausagePaint = (t) => {
  const base = ramp(t, COOK.sausage);
  const g = sm(0.3, 0.62, t) * (1 - 0.5 * sm(0.85, 1, t));
  const burnt = sm(0.78, 1, t);
  const dark = new Color(2758156);
  return (x, y, z) => {
    const n = noise3(x * 140, y * 140, z * 140, 3);
    const c = scale(base, 0.92 + 0.14 * n);
    c.lerp(scale(base, 0.8), sm(SAUS_L / 2 - 0.012, SAUS_L / 2, Math.abs(x)) * 0.5);
    const contact = sm(0.45, 0.75, Math.abs(y) / SAUS_R);
    if (g > 0 && contact > 0 && grillMask(x + z * 0.9 + (y > 0 ? 0 : 0.011), 0.022, 0.26)) c.lerp(dark, g * 0.85 * contact);
    if (burnt > 0) {
      const m = noise3(x * 60, y * 220, z * 220, 11);
      c.lerp(mixHex(1379336, 5910554, sm(0.35, 0.75, m)), burnt * 0.85);
      const crack = sm(0.03, 8e-3, Math.abs(noise3(x * 45, y * 120, z * 120, 13) - 0.5));
      c.lerp(new Color(10111526), crack * burnt * 0.8);
      c.lerp(new Color(6958102), sm(SAUS_L / 2 - 0.02, SAUS_L / 2 - 4e-3, Math.abs(x)) * burnt * 0.4);
    }
    return c;
  };
};
function bunHalf(L, W, H) {
  const g = surface(
    28,
    20,
    (u, v) => {
      const e = Math.pow(Math.max(0, 1 - (2 * u - 1) ** 2), 0.42);
      const th = v * TAU;
      const h = -Math.cos(th);
      const s = Math.max(0, Math.sin(th));
      const top = h > 0 ? 1 - 0.08 * h * h : 1;
      return [(u - 0.5) * L, H + H * h * e * top, W * s * e * (0.85 + 0.15 * Math.sin(th))];
    },
    { closedV: true }
  );
  return paint(
    crease(g, 62),
    (x, y, z) => {
      if (z < 12e-4) return mixHex(15983810, 15258280, sm(0.6, 1, Math.abs(x) / (L / 2)));
      const top = sm(H * 0.9, H * 2, y);
      const c = mixHex(14989432, 12085548, top * 0.9 + 0.1 * sm(L * 0.3, L * 0.5, Math.abs(x)));
      return scale(c, 0.95 + 0.08 * noise3(x * 90, y * 90, z * 90, 5));
    },
    true
  );
}
function bunGeo(open) {
  const half = bunHalf(0.17, 0.03, 0.021);
  half.rotateX(open);
  const other = mirror(half, "z");
  const g = merge([half, other], true);
  g.computeBoundingBox();
  const lift = -g.boundingBox.min.y;
  g.translate(0, lift, 0);
  const topY = g.boundingBox.max.y + lift;
  return { geo: g, seatY: lift + SAUS_R / Math.sin(Math.max(open, 0.05)) - 3e-3, topY };
}
function hotDogToppings(b, cy, rnd) {
  const surfY = (z) => cy + Math.sqrt(Math.max(0, SAUS_R * SAUS_R - z * z));
  const line = (name, hex, fn, r) => {
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const z = fn(t) - 2e-3;
      pts.push([-0.058 + 0.116 * t, surfY(z) + r * 0.45, z]);
    }
    b.part(name).add(col(sweep(pts, (t) => r * (0.75 + 0.25 * Math.sin(PI * t)), { seg: 48, radial: 6, caps: "round" }), hex), "vc.gloss");
  };
  line("ketchup", 13114906, (t) => 65e-4 * (2 * Math.abs(t * 7 % 1 - 0.5) * 2 - 1), 26e-4);
  line("mustard", 15777816, (t) => 4e-3 * Math.sin(t * TAU * 5 + 1), 21e-4);
  const bits = (name, n, hexes, s) => {
    const p = b.part(name);
    for (let i = 0; i < n; i++) {
      const x = -0.06 + 0.12 * rnd();
      const z = (rnd() - 0.5) * 0.014;
      const g = rbox(s * (0.8 + 0.4 * rnd()), s, s * (0.8 + 0.4 * rnd()), s * 0.25);
      p.add(col(g, hexes[i % hexes.length]), "vc.gloss", { p: [x, surfY(z) + s * 0.25, z], r: [rnd() * 0.6, rnd() * 3, rnd() * 0.6] });
    }
  };
  bits("relish", 26, [5213986, 6989872, 4160028], 34e-4);
  bits("onions", 22, [16052450, 15393484], 36e-4);
  const kraut = b.part("sauerkraut");
  for (let i = 0; i < 16; i++) {
    const x = -0.056 + 0.112 * (i / 15) + (rnd() - 0.5) * 6e-3;
    const z0 = (rnd() - 0.5) * 0.01;
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const z = z0 + (t - 0.5) * 0.014;
      pts.push([x + Math.sin(t * 5 + i) * 4e-3, surfY(z) + 16e-4 + Math.sin(t * PI) * 15e-4, z]);
    }
    kraut.add(col(sweep(pts, 11e-4, { seg: 8, radial: 4, caps: true }), i % 2 ? 15655588 : 14865546), "vc.satin");
  }
}
const BOWLS = {
  ramen: { r: 0.1, h: 0.092, bowl: "ceramic.dark", inner: "ceramic.white", profile: [[0.4, 0], [0.42, 0.045, 1], [0.38, 0.075, 1], [0.54, 0.12], [0.8, 0.36], [0.95, 0.7], [1, 1]] },
  pho: { r: 0.11, h: 0.08, bowl: "ceramic.white", inner: "ceramic.white", profile: [[0.38, 0], [0.4, 0.05, 1], [0.36, 0.08, 1], [0.56, 0.16], [0.84, 0.42], [0.97, 0.75], [1, 1]] },
  udon: { r: 0.095, h: 0.085, bowl: "lacquer.black", inner: "lacquer.red", profile: [[0.46, 0], [0.48, 0.06, 1], [0.44, 0.09, 1], [0.6, 0.15], [0.86, 0.4], [0.98, 0.72], [1, 1]] },
  rice: { r: 0.066, h: 0.066, bowl: "ceramic.glaze", inner: "ceramic.white", profile: [[0.42, 0], [0.44, 0.06, 1], [0.4, 0.1, 1], [0.6, 0.2], [0.86, 0.48], [0.98, 0.78], [1, 1]] }
};
const SOUPS = { shoyu: 9326370, miso: 12880458, tonkotsu: 15391938, pho: 12094032, curry: 12088362 };
const NOODLE_COL = { ramen: 15915404, pho: 16184038, udon: 16315624, rice: 16447728 };
const TOPPINGS = ["chashu", "egg", "nori", "scallions", "naruto", "corn"];
function refreshBowl(o, s) {
  const fill = String(s.fill ?? "noodles");
  const d = o.userData.bowl;
  if (!d) return;
  vis(o, "broth", fill !== "empty");
  vis(o, "noodles", fill === "noodles");
  // v96: toppings float on a broth-only bowl too (Muse round 2 ramen s2: broth went in before the noodles, so the
  // egg and nori the player added never showed).
  for (const t of TOPPINGS) vis(o, t, fill !== "empty" && !!s[t]);
  const surf = o.getObjectByName("surface");
  if (surf) surf.position.y = fill === "empty" ? d.floorY : d.brothY;
  const temp = clamp01(Number(s.temp ?? 1));
  const steam = o.getObjectByName("steam");
  if (steam) {
    steam.visible = fill !== "empty" && !!s.steam && temp > 0.12;
    steam.scale.set(1, 0.25 + 0.75 * temp, 1);
  }
  const broth = o.getObjectByName("broth");
  if (broth && !broth.userData.fixed) {
    const base = new Color(SOUPS[String(s.soup)] ?? SOUPS.shoyu);
    repaint(o, "broth", (x, _y, z) => {
      const n = noise3(x * 260, 1.3, z * 260, 9);
      const edge2 = sm(0.6, 1, Math.hypot(x, z) / 0.09);
      return scale(base, (0.92 + 0.06 * edge2) * (n > 0.72 ? 1 + 0.3 * temp : 1 - 0.04 * (1 - temp)));
    });
  }
}
const CHEESES = {
  cheddar: { paste: 16306810, rind: 11569232, wax: false, rindW: 6e-3 },
  gouda: { paste: 15978602, rind: 12854300, wax: true, rindW: 3e-3 },
  brie: { paste: 15983542, rind: 16184038, wax: false, rindW: 35e-4 },
  swiss: { paste: 16114854, rind: 14200154, wax: false, rindW: 4e-3 },
  blue: { paste: 15920344, rind: 9342076, wax: false, rindW: 4e-3 },
  small: { paste: 15978338, rind: 14196766, wax: true, rindW: 3e-3 }
};
const CHEESE_VARIANTS = ["cheddar", "gouda", "brie", "swiss", "blue", "small", "wire"];
const CHEESE_NOTCH = 0.75;
function cheeseDims(v) {
  if (v === "brie") return { R: 0.12, H: 0.036 };
  if (v === "small") return { R: 0.075, H: 0.065 };
  return { R: 0.175, H: 0.1 };
}
function cheeseProfile(R, H) {
  const e = Math.min(0.014, H * 0.16);
  const out = [[0, 0], [R * 0.2, 0], [R * 0.4, 0], [R * 0.6, 0], [R * 0.8, 0], [R - e, 0], [R - e * 0.3, e * 0.25], [R, e]];
  const bulge = R * 0.02;
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    out.push([R + bulge * Math.sin(PI * t), e + (H - 2 * e) * t]);
  }
  out.push([R, H - e], [R - e * 0.3, H - e * 0.25], [R - e, H], [R * 0.8, H], [R * 0.6, H], [R * 0.4, H], [R * 0.2, H], [0, H]);
  return out;
}
function cheeseSector(b, v, phi0, phiLen, seed) {
  const { R, H } = cheeseDims(v);
  const cs = CHEESES[v];
  const prof = cheeseProfile(R, H);
  const whole = phiLen >= TAU - 1e-6;
  const seg = Math.max(6, Math.round(phiLen / TAU * (R > 0.1 ? 48 : 36)));
  const rindG = lathe(prof, seg, 50, phi0, phiLen);
  paint(rindG, (x, y, z) => {
    const n = noise3(x * 16, y * 16, z * 16, seed);
    const n2 = noise3(x * 160, y * 160, z * 160, seed + 3);
    if (cs.wax) return scale(cs.rind, 0.94 + 0.08 * n);
    if (v === "brie") return scale(cs.rind, 0.93 + 0.07 * n2 - (n > 0.7 ? 0.08 : 0));
    if (v === "blue") {
      const m = noise3(x * 13, y * 13, z * 13, seed + 5);
      return mixHex(cs.rind, m > 0.55 ? 13816002 : 6580828, sm(0.05, 0.25, Math.abs(m - 0.55)) * 0.7).multiplyScalar(0.92 + 0.14 * n);
    }
    const edge2 = 1 - sm(0, 0.012, Math.min(y, H - y));
    return scale(cs.rind, 0.86 + 0.18 * n - 0.1 * edge2);
  });
  b.add(rindG, cs.wax ? "vc.satin" : "vc.matte");
  if (v === "small" && whole) {
    b.add(col(torus(R + R * 0.02, 16e-4, 6, 48).rotateX(PI / 2), scale(cs.rind, 0.9)), "vc.satin", { p: [0, H / 2, 0] });
    b.add(cyl(R * 0.42, 8e-4, 28), "paper.white", { p: [0, H - 2e-4, 0] });
    b.add(torus(R * 0.36, 12e-4, 4, 28).rotateX(PI / 2), "paint.primary", { p: [0, H + 6e-4, 0] });
  }
  if (whole) return;
  const holes = [];
  if (v === "swiss") {
    let s = seed;
    const r = () => ((s = s * 16807 % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 16; i++) holes.push([R * (0.15 + 0.72 * r()), H * (0.2 + 0.6 * r()), 8e-3 + 9e-3 * r()]);
  }
  const side = prof.filter(([r]) => r >= R - Math.min(0.014, H * 0.16) - 1e-9).map(([r, y]) => [y, r]);
  const rAt = (y) => table(side, y);
  for (const [phi, flip] of [
    [phi0, false],
    [phi0 + phiLen, true]
  ]) {
    const sx = Math.sin(phi);
    const cz = Math.cos(phi);
    const face = surface(
      24,
      16,
      (u, w) => {
        const py = w * H;
        const pr = rAt(py);
        return [sx * pr * u, py, cz * pr * u];
      },
      { flip }
    );
    const faceP = paint(
      face,
      (x, y, z) => {
        const r = Math.hypot(x, z);
        const rw = cs.rindW;
        const outerR = R + R * 0.02 * Math.sin(PI * clamp01(y / H));
        if (r > outerR - rw * 1.4 || y < rw || y > H - rw) return scale(cs.rind, cs.wax ? 1 : 0.92);
        let c = scale(cs.paste, 0.96 + 0.06 * noise3(r * 80, y * 80, phi, seed));
        for (const [hr, hy, hs] of holes) {
          const d = Math.hypot(r - hr, y - hy) / hs;
          if (d < 1) c = scale(cs.paste, 0.5 + 0.28 * d + 0.12 * sm(0, -1, (y - hy) / hs));
          else if (d < 1.25) c = scale(cs.paste, 0.9 + 0.08 * (d - 1) * 4);
        }
        if (v === "blue") {
          const n = noise3(r * 40 + Math.sin(y * 90) * 0.3, y * 40, phi * 3 + 1, seed + 7);
          const n2 = noise3(r * 90, y * 90, phi * 5, seed + 11);
          const vein = Math.max(sm(0.54, 0.66, n), sm(0.7, 0.8, n2) * 0.8);
          if (vein > 0) c = mixHex(cs.paste, 5797002, vein * 0.85).lerp(new Color(3954282), sm(0.8, 1, vein) * 0.5);
        }
        if (v === "brie") c.lerp(new Color(16179872), sm(0.012, 0, Math.abs(y - H / 2)) * 0.4);
        return c;
      },
      true
    );
    b.add(faceP, "vc.satin");
  }
}
const EGG_H = 0.057;
const EGG_R = 0.0218;
const SHELLS = { brown: 13207900, white: 16117731, golden: 15840314 };
function eggProfile(t0, t1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = lerp(t0, t1, i / n);
    out.push([eggR(t, EGG_R), t * EGG_H]);
  }
  return out;
}
const shellPaint = (v, seed) => (x, y, z) => {
  const base = SHELLS[v] ?? SHELLS.brown;
  if (v === "golden") return scale(base, 0.95 + 0.1 * noise3(x * 90, y * 90, z * 90, seed));
  const n = noise3(x * 70, y * 70, z * 70, seed);
  const sp = noise3(x * 900, y * 900, z * 900, seed + 2);
  return scale(base, 0.94 + 0.08 * n - (v === "brown" && sp > 0.82 ? 0.16 : 0));
};
function shellHalf(tc, top, v, seed) {
  const th = 7e-4;
  const n = 9;
  let pts;
  if (!top) {
    const outer = eggProfile(0, tc, n);
    const inner = outer.slice().reverse().filter(([r, y]) => y > th * 1.5 && r > th * 2).map(([r, y]) => [r - th, y]);
    pts = [...outer, ...inner, [0, th]];
  } else {
    const outer = eggProfile(tc, 1, n);
    const inner = outer.filter(([r, y]) => y < EGG_H - th * 1.5 && r > th * 2).map(([r, y]) => [r - th, y]).reverse();
    pts = [[0, EGG_H - th], ...inner, ...outer];
  }
  const yc = tc * EGG_H;
  const g = lathe(pts, 36, 0);
  const zig = (a) => {
    const k = (a / TAU * 11 % 1 + 1) % 1;
    return 22e-4 * (Math.abs(k - 0.5) * 2 - 0.5) * (1 + 0.4 * Math.sin(a * 3 + seed));
  };
  deform(
    g,
    (p) => {
      if (Math.abs(p.y - yc) < 1e-5) p.y += (top ? -1 : 1) * zig(Math.atan2(p.z, p.x));
    },
    true
  );
  const out = crease(g, 55);
  const sp = shellPaint(v, seed);
  paint(out, (x, y, z) => Math.hypot(x, z) < eggR(clamp01(y / EGG_H), EGG_R) - th * 0.5 ? 16183524 : sp(x, y, z));
  return out;
}
const FRIED_R = 0.058;
const friedF = (a) => 1 + 0.16 * (noise3(Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0.3, 5) - 0.5) * 2;
const eggWhitePaint = (t) => (x, y, z) => {
  const rn = slabR(x, z, FRIED_R, FRIED_R, friedF);
  const c = mixHex(14473414, 16513780, sm(0, 0.35, t));
  if (t < 0.25) c.lerp(new Color(13225148), sm(0.5, 0.1, rn) * 0.75 * (1 - t / 0.25));
  const crisp = sm(0.5, 0.95, t) * sm(0.7, 1, rn + 0.12 * (noise3(x * 300, 0, z * 300, 4) - 0.5));
  c.lerp(new Color(t > 0.92 ? 5913118 : 13144136), crisp);
  return scale(c, 0.97 + 0.04 * noise3(x * 200, y * 200, z * 200, 2));
};
const yolkPaint = (t) => {
  const c = ramp(t, [16227352, 16098602, 15905861, 15647334]);
  return (x, y, z) => scale(c, 0.96 + 0.06 * noise3(x * 300, y * 300, z * 300, 6));
};
const MEATS = ["steak", "drumstick", "roastChicken", "fishFillet", "kebab", "bacon", "shrimp", "fishOnStick"];
const STEAK_F = (a) => 1 + 0.07 * Math.sin(2 * a + 1) + 0.05 * Math.sin(3 * a - 0.4) + 0.03 * Math.sin(5 * a + 2);
const FILLET_F = (a) => 1 + 0.04 * Math.sin(3 * a);
const DRUM_R = [
  [0, 0.019],
  [0.1, 0.025],
  [0.28, 0.027],
  [0.45, 0.02],
  [0.57, 0.011],
  [0.63, 62e-4],
  [0.88, 56e-4],
  [0.93, 85e-4],
  [0.97, 0.0105],
  [1, 9e-3]
];
function drumGeo(a, e, s = 1) {
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    pts.push([lerp(a[0], e[0], t), lerp(a[1], e[1], t) + Math.sin(PI * t) * 4e-3 * s, lerp(a[2], e[2], t)]);
  }
  return sweep(pts, (t) => table(DRUM_R, t) * s * (1 + (t < 0.55 ? 0.04 * Math.sin(t * 40) : 0)), { seg: 30, radial: 12, caps: "round" });
}
function boneDist(p, a, e, t0 = 0.62) {
  const s = [lerp(a[0], e[0], t0), lerp(a[1], e[1], t0), lerp(a[2], e[2], t0)];
  const d = [e[0] - s[0], e[1] - s[1], e[2] - s[2]];
  const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const k = clamp01(((p[0] - s[0]) * d[0] + (p[1] - s[1]) * d[1] + (p[2] - s[2]) * d[2]) / l2);
  return Math.hypot(p[0] - s[0] - d[0] * k, p[1] - s[1] - d[1] * k, p[2] - s[2] - d[2] * k);
}
const DRUM_A = [-0.062, 0.027, 0];
const DRUM_E = [0.068, 0.011, 0];
const CHICK_DRUMS = [-1, 1].map((s) => [[s * 0.072, 0.058, -0.02], [s * 0.03, 0.086, 0.106]]);
const poultryPaint = (t, bone, roast = 0) => {
  const base = ramp(t, COOK.poultry);
  return (x, y, z) => {
    if (bone(x, y, z)) return mixHex(15787730, 6965808, sm(0.7, 1, t));
    const n = noise3(x * 110, y * 110, z * 110, 8);
    const c = scale(base, 0.9 + 0.16 * n - roast * sm(0.05, 0.1, y) * 0.14 * sm(0.3, 0.8, t));
    if (roast > 0) {
      const k = sm(0.3, 0.7, t) * roast;
      const craze = sm(0.035, 8e-3, Math.abs(noise3(x * 70, y * 70, z * 70, 12) - 0.5));
      c.multiplyScalar(1 - 0.25 * craze * k);
      if (noise3(x * 260, y * 260, z * 260, 14) > 0.82) c.lerp(new Color(15250536), 0.22 * k);
    }
    return c;
  };
};
const meatPaint = (t) => {
  const m = ramp(t, COOK.steak);
  return (x, y, z) => {
    const c = scale(m, 0.9 + 0.18 * noise3(x * 120, y * 120, z * 120, 12));
    const edge2 = noise3(x * 300, y * 300, z * 300, 2) > 0.7 ? sm(0.4, 0.9, t) : 0;
    return c.lerp(new Color(1971214), edge2 * 0.7);
  };
};
const SIDES = ["carton", "basket", "nuggets", "soda"];
function friesPaint(t) {
  const base = ramp(t, COOK.fries);
  const tip = ramp(Math.min(1, t + 0.18), COOK.fries);
  return (x, y, z) => {
    const c = scale(base, 0.86 + 0.22 * noise3(x * 90 + 3, z * 90, y * 4, 21));
    return c.lerp(tip, sm(0.075, 0.11, y) * 0.7 * noise3(x * 140, z * 140, 2.5, 4));
  };
}
function fryGeo(len, rnd, w = 75e-4) {
  const g = cbox(w, len, w, 18e-4);
  const k = (rnd() - 0.5) * 1.2;
  deform(g, (v) => {
    if (v.y > len / 2 - 2e-3) v.y += v.x * k;
  });
  g.translate(0, len / 2, 0);
  return g;
}
const CARTON_H = 0.12;
const CARTON_PROFILE = [
  [0.64, 0],
  [0.66, 2e-3],
  [0.8, 0.054],
  [1, CARTON_H]
];
const cartonTop = (a) => {
  const s = Math.sin(a);
  return CARTON_H * (0.74 + 0.26 * Math.pow(Math.abs(s), 1.6)) * (s > 0 ? 0.92 : 1);
};
function cartonGeo(rx, rz) {
  const f = 6e-3;
  const g = shell(CARTON_PROFILE, 0.022, f, 56, 6e-4);
  deform(
    g,
    (v) => {
      if (v.y > f + 1e-6) v.y = f + (v.y - f) * ((cartonTop(Math.atan2(v.z, v.x)) - f) / (CARTON_H - f));
    },
    true
  );
  squarify(g, rx, rz, 5);
  return crease(g, 40);
}
const CUTLERY = ["fork", "knife", "spoon", "soupSpoon", "teaspoon", "chopsticks", "setting"];
const CUT_MAT = { steel: "metal.steel", wood: "wood.light", plastic: "plastic.white" };
function flatware(pts, thick, bend) {
  const g = extrude(polyShape(pts), 1, {
    bevel: 0,
    curveSegs: 4,
    deg: 35,
    warp: (v) => {
      v.z *= thick(v.y, v.x);
    }
  });
  g.rotateX(PI / 2);
  deform(
    g,
    (v) => {
      v.y += bend(v.z);
    },
    true
  );
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox.min.y, 0);
  return g;
}
function edge(hw, z0, z1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const z = lerp(z0, z1, i / n);
    out.push([table(hw, z), z]);
  }
  return out;
}
function handleEnd(r) {
  const out = [];
  for (let i = 1; i < 8; i++) {
    const a = PI + i / 8 * PI;
    out.push([Math.cos(a) * r, r + Math.sin(a) * r]);
  }
  return out;
}
function forkGeo() {
  const hw = [
    [0.0105, 0.0105],
    [0.035, 0.0122],
    [0.07, 0.0102],
    [0.112, 49e-4],
    [0.124, 48e-4],
    [0.14, 94e-4],
    [0.152, 0.0124]
  ];
  const right = edge(hw, 0.0105, 0.152, 16);
  const W = 0.0124;
  const slot = 19e-4;
  const tw = (2 * W - 3 * slot) / 4;
  const tines = [];
  for (let k = 0; k < 4; k++) {
    const xr = W - k * (tw + slot);
    const xl = xr - tw;
    tines.push([xr - tw * 0.08, 0.194], [xr - tw * 0.3, 0.2], [xl + tw * 0.3, 0.2], [xl + tw * 0.08, 0.194]);
    if (k < 3) tines.push([xl, 0.163], [xl - slot / 2, 0.1605], [xl - slot, 0.163]);
  }
  const left = right.map(([x, z]) => [-x, z]).reverse();
  const pts = [...right, ...tines, ...left, ...handleEnd(0.0105)];
  return flatware(pts, (z) => table([[0, 32e-4], [0.11, 34e-4], [0.14, 26e-4], [0.2, 22e-4]], z), (z) => 4e-3 * (1 - sm(0, 0.1, z)) + 5e-3 * sm(0.13, 0.2, z));
}
const KNIFE_L = 0.222;
function knifeGeo() {
  const hw = [
    [72e-4, 72e-4],
    [0.05, 74e-4],
    [0.09, 62e-4],
    [0.099, 52e-4],
    [0.104, 59e-4],
    [0.115, 59e-4]
  ];
  const right = edge(hw, 72e-4, 0.115, 12);
  const blade = [
    [64e-4, 0.12],
    [66e-4, 0.16],
    [64e-4, 0.195],
    [52e-4, 0.207],
    [28e-4, 0.2165],
    [-8e-4, 0.2215],
    [-44e-4, 0.2205],
    [-86e-4, 0.2145],
    [-0.0118, 0.203],
    [-0.0134, 0.185],
    [-0.0138, 0.16],
    [-0.0128, 0.137],
    [-0.0102, 0.123],
    [-68e-4, 0.118]
  ];
  const left = right.map(([x, z]) => [-x, z]).reverse();
  const pts = [...right, ...blade, ...left, ...handleEnd(72e-4)];
  return flatware(
    pts,
    (z, x) => {
      const t = table([[0, 46e-4], [0.096, 46e-4], [0.102, 6e-3], [0.115, 6e-3], [0.122, 24e-4], [0.15, 2e-3], [0.222, 14e-4]], z);
      return z > 0.12 ? t * (1 - 0.6 * sm(5e-3, -0.012, x)) : t;
    },
    (z) => 2e-3 * (1 - sm(0, 0.1, z))
  );
}
function spoonGeo(rx, rz, d, s = 1) {
  const neck = 0.128;
  const end = neck - 1e-3;
  const hw = [
    [0.011, 0.0108],
    [0.04, 0.0116],
    [0.08, 78e-4],
    [0.112, 44e-4],
    [end - 6e-3, 42e-4],
    [end, 48e-4]
  ];
  const right = edge(hw, 0.011, end, 14);
  const left = right.map(([x, z]) => [-x, z]).reverse();
  const th = 22e-4;
  const handle = flatware([...right, ...left, ...handleEnd(0.011)], (z) => table([[0, 32e-4], [0.1, 28e-4], [neck - 0.01, th]], z), (z) => (d + 2e-4 - th) * sm(0.02, neck - 6e-3, z));
  const bowl = shell(
    [
      [0.38, 0],
      [0.72, d * 0.3],
      [0.93, d * 0.72],
      [1, d]
    ],
    0.065,
    11e-4,
    32,
    2e-4
  );
  deform(
    bowl,
    (v) => {
      const front = v.z > 0 ? 1.06 : 0.94;
      v.x *= rx * (v.z > 0 ? 1.03 : 0.95);
      v.z *= rz * front;
    },
    true
  );
  const bg = crease(bowl, 50);
  bg.translate(0, 0, neck + rz * 0.94 - 2e-3);
  const g = merge([handle, bg], false);
  if (s !== 1) g.scale(s, s, s);
  return g;
}
const PINS = ["handled", "french", "marble", "dough"];
function barrel(len, r, look, seed) {
  const e = Math.min(0.012, r * 0.4);
  const pts = [[0, -len / 2], [r * 0.82, -len / 2], [r * 0.97, -len / 2 + e * 0.3], [r, -len / 2 + e]];
  for (let i = 1; i < 8; i++) pts.push([r, -len / 2 + e + (len - 2 * e) * i / 8]);
  pts.push([r, len / 2 - e], [r * 0.97, len / 2 - e * 0.3], [r * 0.82, len / 2], [0, len / 2]);
  const g = lathe(pts, 32, 40);
  g.rotateZ(-PI / 2);
  if (look === "wood") return grain(g, { axis: "x", scale: 34, strength: 0.14, seed });
  return tint(g, (x, y, z) => {
    const n = noise3(x * 18, y * 60, z * 60, seed);
    const v = Math.abs(n - 0.5);
    return v < 0.025 ? 0.72 + v * 6 : 0.97 + 0.03 * noise3(x * 90, y * 90, z * 90, 2);
  });
}
function pinHandle(len, r) {
  const g = lathe(
    [
      [0, 0],
      [r * 0.55, 0],
      [r * 0.6, len * 0.07],
      [r * 0.72, len * 0.12],
      [r * 0.95, len * 0.55],
      [r, len * 0.82],
      [r * 0.86, len * 0.96],
      [0, len]
    ],
    18,
    40
  );
  g.rotateZ(-PI / 2);
  return g;
}
function doughGeo(t, seed) {
  const r0 = 0.045;
  const V = 4 / 3 * PI * r0 ** 3;
  const H = 2 * r0 * Math.pow(4e-3 / (2 * r0), t);
  const p = 2.3 + 7.7 * t;
  const k = 2 / 3 + 0.25 * (1 - 2 / p);
  const R = Math.sqrt(V / (PI * H * k));
  const pts = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const th = -PI / 2 + PI * i / n;
    pts.push([R * Math.pow(Math.max(0, Math.cos(th)), 2 / p), H / 2 * (1 + Math.sin(th))]);
  }
  const g = lathe(pts, 44, 0);
  deform(g, (v) => {
    const a = Math.atan2(v.z, v.x);
    const kk = 1 + (0.03 + 0.06 * t) * (noise3(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0.7, seed) - 0.5) * 2;
    v.x *= kk;
    v.z *= kk;
  });
  return paint(g, (x, y, z) => {
    const f = noise3(x * 140, y * 140, z * 140, seed + 4);
    return scale(15917762, 0.95 + 0.06 * noise3(x * 40, y * 40, z * 40, seed) + (f > 0.78 ? 0.06 : 0));
  });
}
const BAKEWARE = ["sheet", "muffin", "loaf", "cake", "rack"];
function loop(rx, rz, y, p, n = 64) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)), p), 1 / p);
    out.push([Math.cos(a) * k * rx, y, Math.sin(a) * k * rz]);
  }
  return out;
}
function pan(rx, rz, H, flare, p, wall) {
  const g = shell(
    [
      [1 - flare, 0],
      [1 - flare + 6e-3, 2e-3],
      [1, H]
    ],
    wall,
    12e-4,
    64
  );
  squarify(g, rx, rz, p);
  return crease(g, 40);
}
const STRAINERS = ["tebo", "colander", "sieve", "spider"];
function meshShell(outer, wall, seg, kind, band = [0, 1e9]) {
  const g = crease(shell(outer, wall, outer[0][1] + wall, seg, wall * 0.3), 40);
  const ys = outer.map(([, y]) => y);
  const rowOf = (y) => {
    let i = 0;
    while (i < ys.length - 1 && ys[i + 1] < y) i++;
    return i;
  };
  return paint(
    g,
    (x, y, z) => {
      const u = Math.floor((Math.atan2(z, x) + PI * 1.5) / TAU * seg);
      const v = rowOf(y);
      const top = y > ys[ys.length - 1] - wall * 0.5;
      if (top) return 12896978;
      if (kind === "mesh") return (u + v) % 2 ? 10791602 : 8159882;
      const inBand = y > band[0] && y < band[1];
      return inBand && u % 3 === 0 && v % 2 === 0 ? 2895410 : 13620442;
    },
    true
  );
}
function outline(r, y0, y1, n, pow = 1) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const y = y0 + (y1 - y0) * Math.pow(i / n, pow);
    out.push([r(y), y]);
  }
  return out;
}
const BLENDERS = ["classic", "smoothie", "stick"];
function drinkGeo(d, fill, dip) {
  const y1 = d.y0 + (d.yMax - d.y0) * clamp01(fill);
  const rin = (y) => table(d.prof, y);
  const pts = [[0, d.y0], [rin(d.y0), d.y0]];
  for (const [y] of d.prof) if (y > d.y0 + 2e-3 && y < y1 - 2e-3) pts.push([rin(y), y]);
  const rr = rin(y1);
  pts.push([rr, y1 + dip * 0.45], [rr * 0.85, y1 + dip * 0.05], [rr * 0.6, y1 - dip * 0.38], [rr * 0.32, y1 - dip * 0.78], [0, y1 - dip]);
  const g = lathe(pts.map(([r, y]) => [r, y]), 40, 0);
  squarify(g, d.rx, d.rx, d.p);
  return paint(crease(g, 50), () => 16777215);
}
function swirlGeo(d, fill, dip) {
  const y1 = d.y0 + (d.yMax - d.y0) * clamp01(fill);
  const rr = table(d.prof, y1);
  const funnel = [
    [0, y1 - dip],
    [rr * 0.32, y1 - dip * 0.78],
    [rr * 0.6, y1 - dip * 0.38],
    [rr * 0.85, y1 + dip * 0.05],
    [rr, y1 + dip * 0.45]
  ];
  const sq = (r, a) => {
    const k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), d.p) + Math.pow(Math.abs(Math.sin(a)), d.p), 1 / d.p);
    return [Math.cos(a) * r * k * d.rx, Math.sin(a) * r * k * d.rx];
  };
  const parts = [];
  for (let arm = 0; arm < 3; arm++) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = rr * (0.92 - 0.78 * t);
      const a = arm / 3 * TAU + t * 3.2;
      const [x, z] = sq(r, a);
      pts.push([x, table(funnel, r) + 12e-4, z]);
    }
    parts.push(sweep(pts, (t) => [8e-4, 4e-3 * (1 - 0.6 * t)], { seg: 16, radial: 4, caps: true, up: [0, 1, 0] }));
  }
  const yr = y1 + dip * 0.45;
  const ring = [];
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * TAU;
    const [x, z] = sq(table(d.prof, Math.min(d.yMax, yr)) - 0.015, a);
    ring.push([x, yr - 2e-3 + 25e-4 * Math.sin(a * 5), z]);
  }
  parts.push(sweep(ring, () => [45e-4, 22e-4], { closed: true, seg: 48, radial: 6, up: [0, 1, 0] }));
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996 + 0.3;
    const y = yr + 8e-3 + i % 3 * 0.01;
    const [x, z] = sq(table(d.prof, Math.min(d.yMax, y)) - 0.02, a);
    parts.push(ellipsoid(24e-4, 36e-4, 24e-4, 6, 4).translate(x, y, z));
  }
  return paint(merge(parts, true), () => 16777215);
}
function refreshBlender(o, s) {
  const run = !!s.running;
  const speed = clamp01(Number(s.speed ?? 0.5));
  vis(o, "lid", s.lid !== false);
  const jd = o.userData.jug;
  const m = o.getObjectByName("drink");
  const f = clamp01(Number(s.fill ?? 0));
  const dip = run && f > 0.05 ? 0.016 + 0.05 * speed * Math.min(1, f * 2) : 0;
  if (jd && m) {
    m.geometry.dispose();
    m.geometry = drinkGeo(jd, Math.max(f, 0.02), dip);
    m.visible = f > 0.01;
  }
  const sw = o.getObjectByName("swirl");
  if (jd && sw) {
    if (dip > 0) {
      sw.geometry.dispose();
      sw.geometry = swirlGeo(jd, Math.max(f, 0.02), dip);
    }
    sw.visible = dip > 0;
  }
  vis(o, "blur", run);
  const blade = o.getObjectByName("blade");
  if (blade) blade.rotation.y = run ? 0.6 + speed * 0.5 : 0;
  const jug = o.getObjectByName("jug");
  if (jug) jug.rotation.z = run ? 6e-3 + 0.012 * speed : 0;
  const dialP = o.getObjectByName("dial");
  if (dialP) dialP.rotation.z = (0.5 - speed) * PI * 1.4;
}
const FRYERS = ["commercial", "home"];
function fryBasket(b, bw, bh, bd) {
  const rows = 10;
  const prof = [[0.93, 0]];
  for (let i = 1; i <= rows; i++) prof.push([0.95 + 0.05 * i / rows, bh * i / rows]);
  const seg = 56;
  const painted = paint(
    crease(shell(prof, 0.02, 3e-3, seg, 1e-3), 40),
    (x, y, z) => {
      if (y > bh - 8e-4) return 12896978;
      const u = Math.floor((Math.atan2(z, x) + PI * 1.5) / TAU * seg);
      const v = y < 31e-4 ? Math.floor((x + 1) / 0.01) + Math.floor((z + 1) / 0.01) : Math.floor(y / (bh / rows));
      return (u * (y < 31e-4 ? 0 : 1) + v) % 2 ? 10791602 : 8159882;
    },
    true
  );
  const gp = crease(squarify(painted, bw / 2, bd / 2, 8), 40);
  gp.translate(0, -bh, bd / 2);
  b.add(gp, "vc.satin");
  b.add(sweep(loop(bw / 2, bd / 2, 0, 8, 48), 25e-4, { closed: true, seg: 72, radial: 6 }), "metal.steel", { p: [0, 0, bd / 2] });
}
function setBasket(o, i, v) {
  const p = o.getObjectByName(`basket${i}`);
  const poses = p?.userData.poses;
  if (!p || !poses) return;
  const t = clamp01(v);
  p.position.set(lerp(poses.hi[0], poses.lo[0], t), lerp(poses.hi[1], poses.lo[1], t), lerp(poses.hi[2], poses.lo[2], t));
  p.rotation.x = lerp(poses.hi[3], poses.lo[3], t);
}
const lib45 = {
  hotDog: {
    budget: "medium",
    desc: "Hot dog parts at real size: assembled hot dog in a 17 cm split bun, a 15 cm sausage (cook state 0 raw pink .. 0.5 browned with grill marks .. 1 burnt) or the bun alone; ketchup / mustard / relish / onions / sauerkraut lines as visibility states. Every piece marks `top`; the bun and the hot dog mark `inside` (sausage seat)",
    category: "kitchen",
    tags: ["hot dog", "hotdog", "sausage", "frank", "wiener", "bun", "ketchup", "mustard", "relish", "grill", "bbq", "ballpark", "street food", "cart", "vendor"],
    variants: HOTDOG,
    anchors: ["top", "grip"],
    heroScale: 1.4,
    states: {
      cook: {
        desc: "sausage doneness: 0 raw pink, 0.5 browned with grill marks, 1 burnt",
        default: 0.55,
        range: [0, 1],
        apply: (o, v) => repaint(o, "sausage", sausagePaint(Number(v)))
      },
      ketchup: { desc: "ketchup zigzag on the sausage", default: true, apply: (o, v) => vis(o, "ketchup", !!v) },
      mustard: { desc: "mustard wave on the sausage", default: true, apply: (o, v) => vis(o, "mustard", !!v) },
      relish: { desc: "green relish bits", default: false, apply: (o, v) => vis(o, "relish", !!v) },
      onions: { desc: "diced onions", default: false, apply: (o, v) => vis(o, "onions", !!v) },
      sauerkraut: { desc: "sauerkraut strands", default: false, apply: (o, v) => vis(o, "sauerkraut", !!v) }
    },
    gallery: {
      sausage: { variant: "sausage" },
      raw: { variant: "sausage", state: { cook: 0 } },
      burnt: { variant: "sausage", state: { cook: 1 } },
      bun: { variant: "bun" },
      loaded: { state: { relish: true, onions: true, sauerkraut: true, mustard: false } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "sausage") {
        b.part("sausage", { p: [0, SAUS_R, 0] }).add(sausageGeo(), "vc.satin");
        b.mark("top", [0, SAUS_R * 2, 0]);
        b.mark("grip", [0, SAUS_R, 0], gripRot([1, 0, 0], [0, 0, 1]));
        return;
      }
      const bun = bunGeo(v === "bun" ? 0.22 : 0.32);
      b.part("bun").add(bun.geo, "vc.matte");
      b.mark("grip", [0, bun.topY * 0.5, 0], gripRot([1, 0, 0], [0, 0, 1]));
      if (v === "bun") {
        b.mark("inside", [0, bun.topY * 0.62, 0]);
        b.mark("top", [0, bun.topY, 0]);
        return;
      }
      const cy = bun.seatY;
      b.part("sausage", { p: [0, cy, 0] }).add(sausageGeo(), "vc.satin");
      hotDogToppings(b, cy, c.rnd);
      b.mark("inside", [0, cy, 0]);
      b.mark("top", [0, cy + SAUS_R + 5e-3, 0]);
    }
  },
  noodleBowl: {
    budget: "medium",
    desc: "Deep ceramic noodle bowl, 20 cm (ramen donburi with a meander band; pho, udon lacquer bowl or a 13 cm rice bowl). Fill state empty / broth / noodles (rice for the rice bowl), soup colour (shoyu, miso, tonkotsu, pho, curry; or the broth slot), topping toggles chashu, soft egg half, nori, scallions, naruto, corn; steam and temp (cooling shrinks and then hides the steam). Anchors inside, surface (moves with the fill), rim",
    category: "kitchen",
    tags: ["ramen", "noodles", "bowl", "donburi", "pho", "udon", "soup", "broth", "rice bowl", "noodle bar", "ramen stand", "japanese", "chashu", "egg", "nori"],
    variants: Object.keys(BOWLS),
    slots: { bowl: "ceramic.dark", inner: "ceramic.white", broth: "vc.gloss" },
    anchors: ["inside", "surface", "rim"],
    heroScale: 1.3,
    states: {
      fill: { desc: "empty bowl, broth only, or broth with noodles (rice) and toppings", default: "noodles", values: ["empty", "broth", "noodles"], apply: (o, v) => refreshBowl(o, st(o, "fill", v)) },
      soup: { desc: "broth colour", default: "shoyu", values: Object.keys(SOUPS), apply: (o, v) => refreshBowl(o, st(o, "soup", v)) },
      chashu: { desc: "two chashu pork slices", default: true, apply: (o, v) => refreshBowl(o, st(o, "chashu", v)) },
      egg: { desc: "soft-boiled egg half", default: true, apply: (o, v) => refreshBowl(o, st(o, "egg", v)) },
      nori: { desc: "nori sheet at the back", default: true, apply: (o, v) => refreshBowl(o, st(o, "nori", v)) },
      scallions: { desc: "sliced scallions", default: true, apply: (o, v) => refreshBowl(o, st(o, "scallions", v)) },
      naruto: { desc: "naruto fish-cake slice", default: true, apply: (o, v) => refreshBowl(o, st(o, "naruto", v)) },
      corn: { desc: "sweet corn", default: false, apply: (o, v) => refreshBowl(o, st(o, "corn", v)) },
      steam: { desc: "steam wisps (while warm)", default: true, apply: (o, v) => refreshBowl(o, st(o, "steam", v)) },
      temp: { desc: "1 hot .. 0 cold: steam shrinks and disappears, fat droplets dull", default: 1, range: [0, 1], apply: (o, v) => refreshBowl(o, st(o, "temp", v)) }
    },
    gallery: {
      empty: { state: { fill: "empty" } },
      broth: { state: { fill: "broth", soup: "tonkotsu" } },
      miso: { state: { soup: "miso", corn: true, naruto: false } },
      pho: { variant: "pho", state: { soup: "pho", nori: false, naruto: false, egg: false } },
      udon: { variant: "udon", state: { chashu: false, nori: false, egg: false } },
      rice: { variant: "rice", state: { soup: "curry", nori: false, naruto: false } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant in BOWLS ? c.variant : "ramen";
      const d = BOWLS[v];
      const rnd = c.rnd;
      const vi = vessel(b, { profile: d.profile, h: d.h, r: d.r, look: c.m("bowl", d.bowl), inner: c.m("inner", d.inner), foot: "ring", wall: d.r * 0.055 });
      const bandY0 = d.h * 0.8;
      const bandY1 = d.h * 0.92;
      const band = [];
      for (let i = 0; i <= 4; i++) {
        const y = lerp(bandY0, bandY1, i / 4);
        band.push([vi.outerR(y) + 6e-4, y]);
      }
      const bandG = lathe([band[0], ...band.map(([r, y]) => [r - 14e-4, y]), ...band.slice().reverse()].reverse(), 72, 0);
      const bandP = paint(
        bandG,
        (x, y, z) => {
          const u = (Math.atan2(z, x) / TAU * 18 % 1 + 1) % 1;
          const w = (y - bandY0) / (bandY1 - bandY0);
          const key = w > 0.12 && w < 0.28 || w > 0.72 && w < 0.88 || u < 0.14 && w < 0.72 || u > 0.5 && u < 0.64 && w > 0.28;
          if (v === "ramen") return key ? 1907226 : 12068380;
          if (v === "rice") return key ? 3104654 : 15921128;
          if (v === "udon") return key ? 13146682 : 1775900;
          return key ? 3039134 : 15921128;
        },
        true
      );
      b.add(bandP, "vc.gloss");
      const brothY = vi.floorY + (vi.rimY - vi.floorY) * 0.7;
      const R = vi.innerR(brothY) - 8e-4;
      b.mark("surface", [0, brothY, 0]);
      const brothG = lathe([[R, brothY], [R * 0.75, brothY], [R * 0.5, brothY], [R * 0.25, brothY], [0, brothY]], 40, 0);
      col(brothG, 16777215);
      const broth = b.part("broth");
      broth.add(brothG, c.m("broth"));
      if (c.overridden("broth")) broth.p.g.userData.fixed = true;
      const nd = b.part("noodles");
      const ncol = NOODLE_COL[v];
      const moundH = v === "rice" ? d.h * 0.42 : 0.012;
      const mR = v === "rice" ? R * 0.98 : R * 0.84;
      const moundY = (r) => brothY - 3e-3 + moundH * (1 - (r / mR) ** 2);
      const mp = [[mR, brothY - 6e-3]];
      for (let i = 6; i >= 0; i--) mp.push([mR * (i / 6), moundY(mR * (i / 6))]);
      const mg = lathe(mp, 40, 0);
      deform(mg, (p) => {
        p.y += (noise3(p.x * 120, 0.5, p.z * 120, 3) - 0.5) * (v === "rice" ? 4e-3 : 2e-3);
      });
      const mgP = paint(
        mg,
        (x, y, z) => {
          if (v === "rice") return scale(ncol, 0.9 + 0.12 * noise3(x * 900, y * 900, z * 900, 2));
          const s = Math.sin((x * 0.8 + z * 0.6) * 520 + Math.sin(z * 200) * 3);
          return scale(ncol, 0.86 + 0.12 * (s > 0.2 ? 1 : 0));
        },
        true
      );
      nd.add(mgP, v === "rice" ? "vc.satin" : "vc.gloss");
      if (v !== "rice") {
        const nr = v === "udon" ? 34e-4 : 14e-4;
        for (let i = 0; i < (v === "udon" ? 6 : 8); i++) {
          const a0 = rnd() * TAU;
          const pts = [];
          for (let k = 0; k <= 8; k++) {
            const t = k / 8;
            const rr = mR * (0.85 - 0.75 * Math.sin(PI * t) * (0.6 + 0.4 * rnd()));
            const a = a0 + t * 2.2;
            const x = Math.cos(a) * rr + Math.sin(t * 9 + i) * 6e-3;
            const z = Math.sin(a) * rr + Math.cos(t * 7 + i) * 6e-3;
            pts.push([x, moundY(Math.min(mR, Math.hypot(x, z))) + nr * 0.6, z]);
          }
          const sec = v === "pho" ? () => [7e-4, 28e-4] : nr;
          nd.add(col(sweep(pts, sec, { seg: 22, radial: 5, caps: true, up: [0, 1, 0] }), scale(ncol, 0.96 + 0.06 * rnd())), "vc.gloss");
        }
      }
      const topAt = (x, z) => moundY(Math.min(mR, Math.hypot(x, z)));
      // v96: toppings sized to read from 1-1.5 m (Muse round 2 ramen s2 judges: "the T1/T2 toppings are tiny", "only
      // a nori-like sheet can be made out"): 5-7 cm pieces and chunky scallion rings and corn instead of 6-8 mm bits.
      const ch = b.part("chashu");
      for (let i = 0; i < 2; i++) {
        const cr = R * 0.38;
        const g = lathe([[0, 0], [cr * 0.55, 0], [cr, 0], [cr, 5e-3], [cr * 0.55, 5e-3], [0, 5e-3]], 20, 0);
        deform(g, (p) => {
          const k = 1 + 0.06 * Math.sin(Math.atan2(p.z, p.x) * 3 + i);
          p.x *= k;
          p.z *= k * 0.85;
        });
        const gp = paint(
          g,
          (x2, _y, z2) => {
            const r = Math.hypot(x2, z2) / cr;
            const sw = Math.sin(Math.atan2(z2, x2) * 2 + r * 9);
            if (r > 0.82) return 9062946;
            return sw > 0.6 ? 15916228 : mixHex(14195322, 12613720, r);
          },
          true
        );
        const x = -R * 0.46 + i * R * 0.2;
        const z = -R * 0.28 + i * R * 0.16;
        ch.add(gp, "vc.satin", { p: [x, topAt(x, z) - 2e-3 + i * 3e-3, z], r: [0.18 - i * 0.05, i * 0.6, 0.12] });
      }
      {
        const x = R * 0.44;
        const z = R * 0.22;
        b.part("egg").add(eggHalf(EGG_H * 1.15, EGG_R * 1.15, { outside: 13144160, white: 16183522, yolk: 15900714, yolkCore: 15234586, seg: 10 }), "vc.gloss", {
          p: [x, topAt(x, z) - 8e-3, z],
          r: [0.12, -0.5, 0.18]
        });
      }
      b.part("nori").add(col(rbox(0.078, 0.092, 16e-4, 7e-4), 1976864), "vc.satin", { p: [R * 0.06, brothY + 0.034, -R * 0.82 + 0.012], r: [-0.42, 0, 0] });
      {
        const nr = R * 0.27;
        const g = lathe([[0, 0], [nr * 0.5, 0], [nr, 0], [nr, 45e-4], [nr * 0.75, 45e-4], [nr * 0.5, 45e-4], [nr * 0.25, 45e-4], [0, 45e-4]], 28, 0);
        deform(g, (p) => {
          const k = 1 + 0.07 * Math.cos(Math.atan2(p.z, p.x) * 14);
          p.x *= k;
          p.z *= k;
        });
        const ng = paint(
          crease(g, 60),
          (x2, y, z2) => {
            if (y < 4e-3) return 16052458;
            const r = Math.hypot(x2, z2) / nr;
            const s = ((r * 2.6 - Math.atan2(z2, x2) / TAU) % 1 + 1) % 1;
            return s < 0.3 && r < 0.9 ? 14833278 : 16184044;
          },
          true
        );
        const x = -R * 0.22;
        const z = R * 0.52;
        b.part("naruto").add(ng, "vc.satin", { p: [x, topAt(x, z) - 15e-4, z], r: [0.15, 0, -0.08] });
      }
      const sc = b.part("scallions");
      for (let i = 0; i < 14; i++) {
        const a = i * 2.39996;
        const rr = R * 0.3 * Math.sqrt((i + 0.5) / 14);
        const x = Math.cos(a) * rr + R * 0.02;
        const z = Math.sin(a) * rr + R * 0.02;
        const g = lathe([[36e-4, 0], [56e-4, 0], [56e-4, 3e-3], [36e-4, 3e-3], [36e-4, 0]], 10, 0);
        sc.add(col(g, i % 3 ? 5217575 : 13625240), "vc.satin", { p: [x, topAt(x, z) + 1e-3, z], r: [rnd() * 0.5, 0, rnd() * 0.5] });
      }
      const cn = b.part("corn");
      for (let i = 0; i < 16; i++) {
        const a = i * 2.39996;
        const rr = R * 0.26 * Math.sqrt((i + 0.5) / 16);
        const x = R * 0.4 + Math.cos(a) * rr;
        const z = -R * 0.42 + Math.sin(a) * rr;
        cn.add(col(ellipsoid(66e-4, 5e-3, 56e-4, 6, 4), i % 4 ? 16236826 : 16773696), "vc.gloss", { p: [x, topAt(x, z) + 28e-4 + (i < 5 ? 3e-3 : 0), z], r: [rnd(), rnd() * 3, 0] });
      }
      const steam = b.part("steam", { p: [0, brothY, 0] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU + 0.5;
        plume(steam, [Math.cos(a) * R * 0.5, 4e-3, Math.sin(a) * R * 0.5], 0.09 + i * 0.015, 0.011, i + 3, 4);
      }
      b.p.g.userData.bowl = { floorY: vi.floorY, brothY };
    }
  },
  cheeseWheel: {
    budget: "medium",
    desc: "Cheese wheel, 35 x 10 cm: rind and paste per variant (cheddar cloth rind, red-waxed gouda, flat bloomy brie, swiss with holes, blue-veined, small 15 cm waxed wheel) and a two-handled cheese wire. Cut state removes a 50 degree wedge and shows it as a separate `wedge` part slid out in front. Anchors top, cut (wedge start), grip",
    category: "kitchen",
    tags: ["cheese", "wheel", "cheddar", "gouda", "brie", "swiss", "emmental", "blue cheese", "wedge", "deli", "cheese shop", "market", "wire", "cutter"],
    variants: CHEESE_VARIANTS,
    anchors: ["top", "cut", "grip"],
    heroScale: 1.1,
    states: {
      cut: {
        desc: "wedge cut out: the wheel opens and the wedge part sits in front of it",
        default: false,
        apply: (o, v) => {
          vis(o, "whole", !v);
          vis(o, "cutWheel", !!v);
          show(o, "wedge", !!v);
          const w = o.getObjectByName("wedge");
          const R = Number(o.userData.cheeseR ?? 0);
          if (w) {
            const d = v ? R * 0.42 : 0;
            w.position.set(Math.sin(CHEESE_NOTCH) * d, 0, Math.cos(CHEESE_NOTCH) * d);
          }
        }
      }
    },
    gallery: {
      cut: { state: { cut: true } },
      gouda: { variant: "gouda", state: { cut: true } },
      brie: { variant: "brie", state: { cut: true } },
      swiss: { variant: "swiss", state: { cut: true } },
      blue: { variant: "blue", state: { cut: true } },
      small: { variant: "small" },
      wire: { variant: "wire" }
    },
    build(c) {
      const b = c.b;
      if (c.variant === "wire") {
        const span = 0.2;
        for (const s of [-1, 1]) {
          b.add(lathe([[0, -0.05], [9e-3, -0.05], [0.0125, -0.044], [0.013, -0.01], [0.012, 0], [0.013, 0.01], [0.0125, 0.044], [9e-3, 0.05], [0, 0.05]], 16, 45), "wood.mid", { p: [s * span, 0.013, 0], r: [PI / 2, 0, 0] });
          b.add(torus(6e-3, 16e-4, 6, 14), "metal.steel", { p: [s * (span - 0.0185), 0.013, 0], r: [PI / 2, 0, 0] });
        }
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          pts.push([lerp(-span + 0.0245, span - 0.0245, t), 0.013 - 0.0105 * Math.sin(PI * t), 0.02 * Math.sin(PI * t)]);
        }
        b.add(sweep(pts, 13e-4, { seg: 36, radial: 6, caps: "round" }), "metal.steel");
        b.mark("grip", [-span, 0.013, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("grip2", [span, 0.013, 0], gripRot([0, 0, 1], [-1, 0, 0]));
        b.mark("top", [0, 0.026, 0]);
        b.mark("cut", [0, 3e-3, 0.02]);
        return;
      }
      const v = c.variant;
      const { R, H } = cheeseDims(v);
      const w = 0.87;
      cheeseSector(b.part("whole"), v, 0, TAU, c.seed);
      cheeseSector(b.part("cutWheel"), v, CHEESE_NOTCH + w / 2, TAU - w, c.seed);
      cheeseSector(b.part("wedge"), v, CHEESE_NOTCH - w / 2, w, c.seed);
      b.p.g.userData.cheeseR = R;
      b.mark("top", [0, H, 0]);
      b.mark("cut", [Math.sin(CHEESE_NOTCH) * R, H, Math.cos(CHEESE_NOTCH) * R], [0, PI + CHEESE_NOTCH, 0]);
      b.mark("grip", [R, H / 2, 0], gripRot([0, 1, 0], [-1, 0, 0]));
    }
  },
  egg: {
    desc: "Single egg, 5.7 cm: whole, cracked (two jagged shell halves for cracking into a bowl), fried (white + yolk, cook 0 runny .. 1 crispy lace edge) or boiled and halved. Variants brown, white, golden (game collectible). Anchors grip, crack (crack point on the side, +Z out), top",
    category: "kitchen",
    tags: ["egg", "eggs", "breakfast", "fried egg", "boiled egg", "shell", "baking", "farm", "chicken", "egg hunt", "easter", "golden egg"],
    variants: ["brown", "white", "golden"],
    anchors: ["grip", "crack", "top"],
    heroScale: 1.6,
    states: {
      form: {
        desc: "whole egg, cracked shell halves, fried egg, boiled halves",
        default: "whole",
        values: ["whole", "cracked", "fried", "boiled"],
        apply: (o, v) => {
          for (const f of ["whole", "cracked", "fried", "boiled"]) show(o, f, f === v);
        }
      },
      cook: {
        desc: "fried: 0 runny clear white .. 0.5 set .. 1 crispy brown lace edge",
        default: 0.5,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          repaint(o, "white", eggWhitePaint(t));
          repaint(o, "yolk", yolkPaint(t));
          show(o, "spill", t < 0.2);
          const y = o.getObjectByName("yolk");
          if (y) y.scale.set(1, lerp(1.15, 0.8, clamp01(t)), 1);
        }
      }
    },
    gallery: {
      white: { variant: "white" },
      golden: { variant: "golden" },
      cracked: { state: { form: "cracked" } },
      fried: { state: { form: "fried" } },
      runny: { state: { form: "fried", cook: 0.05 } },
      crispy: { state: { form: "fried", cook: 1 } },
      boiled: { state: { form: "boiled" } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const g = lathe(eggProfile(0, 1, 16), 24, 0);
      if (v !== "golden") paint(g, shellPaint(v, c.seed));
      b.part("whole").add(g, v === "golden" ? "metal.gold" : "vc.satin");
      const cr = b.part("cracked");
      const tc = 0.6;
      const shellLook = v === "golden" ? "vc.gloss" : "vc.satin";
      cr.add(shellHalf(tc, false, v, c.seed), shellLook);
      const cap = shellHalf(tc, true, v, c.seed);
      cap.rotateX(PI);
      cap.translate(0.046, EGG_H, 0);
      cr.add(cap, shellLook);
      const fr = b.part("fried");
      fr.part("white").add(slab(FRIED_R, FRIED_R, 36e-4, friedF, { seg: 48, dome: 0.55, rings: 7, thin: 0.62 }), "vc.satin");
      const yr = 0.0145;
      const yolk = lathe([[0, -12e-4], [yr * 1.12, -12e-4], [yr * 1.06, 4e-4], [yr * 0.97, 25e-4], [yr * 0.82, 68e-4], [yr * 0.5, 98e-4], [0, 0.0108]], 24, 0);
      fr.part("yolk", { p: [6e-3, 52e-4, -4e-3] }).add(yolk, "vc.gloss");
      const spill = fr.part("spill");
      const sp = [
        [0.012, 62e-4, 0],
        [0.02, 58e-4, 8e-3],
        [0.03, 5e-3, 0.012],
        [0.039, 38e-4, 0.019]
      ];
      spill.add(paint(sweep(sp, (t) => [8e-4 * (1 - 0.5 * t), 6e-3 + 55e-4 * Math.sin(PI * Math.min(1, t * 1.25))], { seg: 20, radial: 10, caps: "round", up: [0, 1, 0] }), (x, y, z) => scale(15963160, 0.95 + 0.07 * noise3(x * 300, y * 300, z * 300, 3))), "vc.gloss");
      const bo = b.part("boiled");
      const half = eggHalf(EGG_H, EGG_R, { outside: 16513264, white: 16513780, yolk: 15909450, yolkCore: 15771706 });
      bo.add(half.clone(), "vc.satin", { p: [-EGG_R - 2e-3, 0, 0] });
      bo.add(half, "vc.satin", { p: [EGG_R + 2e-3, 0, 0], r: [0, PI, 0] });
      b.mark("grip", [0, EGG_H * 0.45, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("crack", [0, EGG_H * 0.55, eggR(0.55, EGG_R)]);
      b.mark("top", [0, EGG_H, 0]);
    }
  },
  meatCut: {
    budget: "medium",
    desc: "Raw and cooked proteins: 22 cm marbled ribeye steak with a fat cap, chicken drumstick, whole roast chicken, salmon fillet with skin, kebab skewer (meat, peppers, onion), bacon strip, curled shrimp, or a whole fish on a stick for survival cooking. Cook state 0 raw .. 0.5 seared with grill marks .. 1 charred. Anchors grip (bone / skewer / tongs point), top",
    category: "kitchen",
    tags: ["meat", "steak", "chicken", "drumstick", "roast", "fish", "salmon", "fillet", "kebab", "skewer", "bacon", "shrimp", "prawn", "grill", "bbq", "cook", "survival", "campfire"],
    variants: MEATS,
    anchors: ["grip", "top"],
    heroScale: 1.3,
    states: {
      cook: {
        desc: "0 raw .. 0.5 seared (grill marks) .. 1 charred",
        default: 0.5,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          const kind = o.userData.variant;
          vis(o, "grill", t > 0.33);
          if (kind === "steak") {
            const m = ramp(t, COOK.steak);
            const fat = ramp(t, COOK.fat);
            repaint(o, "meat", (x, y, z) => {
              const rn = slabR(x, z, 0.11, 0.072, STEAK_F);
              const a = Math.atan2(z / 0.072, x / 0.11);
              const cap = sm(0.74, 0.86, rn) * sm(1.7, 2.1, a) * sm(3.6, 3.2, a);
              const n = noise3(x * 38 + Math.sin(z * 30) * 0.4, y * 20, z * 38, 7);
              const vein = sm(0.04, 0.01, Math.abs(n - 0.5)) * 0.3;
              const fleck = sm(0.7, 0.85, noise3(x * 140, y * 60, z * 140, 9)) * 0.28;
              const marb = Math.max(vein, fleck) * (1 - 0.85 * sm(0.2, 0.6, t));
              const c = m.clone().lerp(fat, Math.max(cap, marb));
              const crust = sm(0.75, 1, t) * noise3(x * 90, y * 90, z * 90, 5);
              c.lerp(new Color(5911576), crust * 0.6);
              return scale(c, 0.93 + 0.1 * noise3(x * 160, y * 160, z * 160, 3));
            });
            repaint(o, "grill", () => t > 0.85 ? 525572 : 2364427);
          } else if (kind === "drumstick") {
            repaint(o, "meat", poultryPaint(t, (x, y, z) => boneDist([x, y, z], DRUM_A, DRUM_E) < 0.0125));
          } else if (kind === "roastChicken") {
            repaint(
              o,
              "meat",
              poultryPaint(t, (x, y, z) => y > 0.07 && CHICK_DRUMS.some(([a, e]) => boneDist([x, y, z], a, e, 0.72) < 68e-4 || Math.hypot(x - e[0], y - e[1], z - e[2]) < 0.0105), 1)
            );
          } else if (kind === "fishFillet") {
            const f = ramp(t, COOK.fish);
            repaint(o, "meat", (x, y, z) => {
              if (y < 25e-4) return mixHex(10528430, 4863528, sm(0.5, 1, t));
              const line = sm(0.6, 0.92, 0.5 + 0.5 * Math.sin((x * 0.8 + Math.abs(z) * 1.1) / 0.024 * TAU));
              const c = f.clone().lerp(new Color(16508120), line * (1 - sm(0.6, 0.9, t)) * 0.6);
              c.lerp(new Color(12089408), sm(0.012, 0.02, y) * sm(0.3, 0.6, t) * 0.6);
              if (t > 0.33 && grillMask(x + z * 0.8, 0.026, 0.2) && y > 8e-3) c.lerp(new Color(2758670), 0.8 * sm(0.33, 0.6, t));
              return scale(c, 0.95 + 0.07 * noise3(x * 150, y * 150, z * 150, 4));
            });
          } else if (kind === "kebab") {
            repaint(o, "meat", meatPaint(t));
            const vg = ramp(t, COOK.veg);
            const cols = o.userData.vegCols ?? [];
            repaint(o, "veg", (x, y, z) => {
              const base = new Color(cols.find((e) => x >= e.x0 && x <= e.x1)?.c ?? 16777215);
              return noise3(x * 300, y * 300, z * 300, 5) > 0.62 ? base.multiply(vg) : base;
            });
          } else if (kind === "bacon") {
            const lean = ramp(t, COOK.bacon);
            const fat = ramp(t, COOK.baconFat);
            repaint(o, "meat", (x, y, z) => {
              const w = (z / 0.03 + 0.5) * 5 + 0.6 * Math.sin(x * 40);
              return scale(Math.floor(w) % 2 === 1 ? fat : lean, 0.92 + 0.14 * noise3(x * 120, y * 300, z * 120, 6));
            });
          } else if (kind === "shrimp") {
            const s = ramp(t, COOK.shrimp);
            repaint(o, "meat", (x, y, z) => {
              const band = Math.sin(Math.atan2(z, x) * 9) > 0.55 ? 1 : 0;
              const c = s.clone().lerp(new Color(t > 0.2 ? 16509148 : 8162444), band * 0.5 * (1 - sm(0.8, 1, t)));
              return scale(c, 0.94 + 0.1 * noise3(x * 300, y * 300, z * 300, 2) - (y > 0.012 ? 0.06 : 0));
            });
          } else if (kind === "fishOnStick") {
            const cooked = ramp(t, [9079424, 11569752, 10512952, 6963234, 2234384]);
            repaint(o, "meat", (x, y, z) => {
              const c = mixHex(5004398, 14672870, sm(0.081, 0.064, y)).lerp(cooked, sm(0, 0.5, t));
              if (Math.abs(y - 0.077 - 4e-3 * Math.sin(x * 20)) < 12e-4) c.multiplyScalar(0.85);
              if (t > 0.33 && grillMask(x + z * 0.5, 0.03, 0.18)) c.lerp(new Color(2758670), 0.7 * sm(0.33, 0.6, t));
              return scale(c, 0.94 + 0.1 * noise3(x * 120, y * 120, z * 120, 3));
            });
          }
        }
      }
    },
    gallery: {
      raw: { state: { cook: 0 } },
      charred: { state: { cook: 1 } },
      drumstick: { variant: "drumstick" },
      roastChicken: { variant: "roastChicken", state: { cook: 0.7 } },
      fishFillet: { variant: "fishFillet", state: { cook: 0 } },
      kebab: { variant: "kebab" },
      bacon: { variant: "bacon", state: { cook: 0.1 } },
      shrimp: { variant: "shrimp" },
      fishOnStick: { variant: "fishOnStick" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const meat = b.part("meat");
      if (v === "steak") {
        const h = 0.025;
        meat.add(gridSlab(0.11, 0.072, h, STEAK_F, { n: 30 }), "vc.satin");
        const gm = b.part("grill");
        const dir = [Math.cos(0.7), Math.sin(0.7)];
        for (let k = -4; k <= 4; k++) {
          const off = k * 0.024;
          const cx = -dir[1] * off;
          const cz = dir[0] * off;
          let s0 = NaN;
          let s1 = NaN;
          for (let s = -0.2; s <= 0.2; s += 2e-3) {
            if (slabR(cx + dir[0] * s, cz + dir[1] * s, 0.11, 0.072, STEAK_F) < 0.64) {
              if (Number.isNaN(s0)) s0 = s;
              s1 = s;
            }
          }
          if (Number.isNaN(s0) || s1 - s0 < 0.02) continue;
          const mid = (s0 + s1) / 2;
          const sl = s1 - s0;
          const band = sweep(
            [
              [-sl / 2, 0, 0],
              [sl / 2, 0, 0]
            ],
            (u) => [45e-5, 28e-4 * (0.55 + 0.45 * Math.sin(PI * Math.min(1, 0.15 + u * 0.7)))],
            { seg: 10, radial: 8, caps: "round", up: [0, 1, 0] }
          );
          gm.add(col(band, 2758670), "vc.matte", { p: [cx + dir[0] * mid, h - 2e-4, cz + dir[1] * mid], r: [0, -0.7, 0] });
        }
        b.mark("grip", [0.105, h / 2, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, h, 0]);
      } else if (v === "drumstick") {
        meat.add(drumGeo(DRUM_A, DRUM_E), "vc.satin");
        b.mark("grip", [0.055, 0.012, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [-0.03, 0.055, 0]);
      } else if (v === "roastChicken") {
        const body = sphere(1, 28, 18);
        deform(body, (p) => {
          const back = p.z < 0 ? 1 + 0.22 * p.z : 1;
          let y = p.y < 0 ? p.y * 0.62 : p.y * (1 + 0.12 * Math.max(0, 1 - Math.abs(p.x) * 2.2));
          y += 0.06 * Math.sin(p.z * 3) * Math.max(0, p.y);
          p.set(p.x * 0.085 * back, y * 0.062 + 0.04, p.z * 0.11);
        });
        meat.add(body, "vc.satin");
        for (const [a, e] of CHICK_DRUMS) {
          const s = Math.sign(a[0]);
          meat.add(ellipsoid(0.034, 0.032, 0.05, 14, 10), "vc.satin", { p: [s * 0.062, 0.052, -0.012], r: [0.15, -s * 0.2, s * 0.25] });
          meat.add(drumGeo(a, e, 0.95), "vc.satin");
          const wing = [
            [s * 0.06, 0.068, -0.07],
            [s * 0.083, 0.05, -0.052],
            [s * 0.086, 0.036, -0.02],
            [s * 0.074, 0.03, -0.062]
          ];
          meat.add(sweep(wing, (t) => 0.012 * (1 - 0.45 * t), { seg: 16, radial: 10, caps: "round" }), "vc.satin");
        }
        b.mark("grip", [0.03, 0.086, 0.106], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("top", [0, 0.11, 0]);
      } else if (v === "fishFillet") {
        const g = gridSlab(0.09, 0.036, 0.016, FILLET_F, { n: 24, dome: 0.25 });
        deform(
          g,
          (p) => {
            const t = clamp01((p.x + 0.09) / 0.18);
            p.z *= 1 - 0.5 * sm(0.35, 1, t);
            p.y *= 1 - 0.45 * sm(0.4, 1, t);
          },
          true
        );
        meat.add(g, "vc.satin");
        b.mark("grip", [0.08, 5e-3, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, 0.02, 0]);
      } else if (v === "kebab") {
        const y = 0.014;
        b.add(rod([-0.16, y, 0], [0.135, y, 0], 25e-4, 25e-4, 8), "wood.light");
        b.add(rod([0.135, y, 0], [0.15, y, 0], 25e-4, 3e-4, 8), "wood.light");
        const vg = b.part("veg");
        const items = ["m", "r", "m", "o", "m", "g", "m", "r", "m"];
        const cols = [];
        let x = -0.085;
        items.forEach((k, i) => {
          if (k === "m") {
            const s = 0.024 + rnd() * 4e-3;
            const g = rboxN(s, s, s, s * 0.22, 2, 2, 2);
            deform(g, (p) => {
              p.multiplyScalar(1 + (noise3(p.x * 120, p.y * 120, p.z * 120 + i, 4) - 0.5) * 0.12);
            });
            meat.add(g, "vc.satin", { p: [x + s / 2, y, 0], r: [rnd() * 0.6, rnd() * 0.4, rnd() * 0.6] });
            x += s + 1e-3;
          } else {
            const s = 0.028;
            const th = k === "o" ? 8e-3 : 5e-3;
            const g = rboxN(th, s, s, th * 0.35, 1, 2, 2);
            deform(g, (p) => {
              p.x += (p.y * p.y + p.z * p.z) * (k === "o" ? 12 : 6);
            });
            vg.add(g, "vc.gloss", { p: [x + th / 2, y, 0], r: [rnd() * 0.8, 0, 0] });
            cols.push({ x0: x - 0.01, x1: x + th + 0.01, c: k === "r" ? 14168094 : k === "g" ? 5020202 : 15524072 });
            x += th + 1e-3;
          }
        });
        b.p.g.userData.vegCols = cols;
        b.mark("grip", [-0.14, y, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, y + 0.016, 0]);
      } else if (v === "bacon") {
        const L = 0.24;
        const g = rboxN(L, 3e-3, 0.03, 12e-4, 46, 1, 6);
        deform(g, (p) => {
          const t = p.x / L + 0.5;
          p.y += 6e-3 + 5e-3 * Math.sin(t * TAU * 3.5 + 0.4) + 15e-4 * Math.sin(p.z * 120 + t * 9);
          p.z += 25e-4 * Math.sin(t * TAU * 1.3);
        });
        g.computeBoundingBox();
        g.translate(0, -g.boundingBox.min.y, 0);
        meat.add(g, "vc.satin");
        b.mark("grip", [-L / 2 + 0.01, 6e-3, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, 0.014, 0]);
      } else if (v === "shrimp") {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const a = -0.4 + i / 10 * PI * 1.25;
          const rr = 0.024 - 6e-3 * (i / 10);
          pts.push([Math.cos(a) * rr, 0, Math.sin(a) * rr]);
        }
        const body = sweep(
          pts,
          (t) => {
            const r = lerp(98e-4, 38e-4, Math.pow(t, 0.9)) * (1 + 0.04 * Math.cos(t * PI * 14));
            return [r * 1.05, r];
          },
          { seg: 40, radial: 12, caps: ["round", true], up: [0, 1, 0] }
        );
        body.computeBoundingBox();
        const lift = -body.boundingBox.min.y;
        body.translate(0, lift, 0);
        meat.add(body, "vc.gloss");
        const end = pts[pts.length - 1];
        const ta = Math.atan2(end[2], end[0]);
        for (const k of [-1, 0, 1]) {
          const fan = ellipsoid(55e-4, 11e-4, 0.0115, 12, 6);
          fan.translate(0, 0, 0.01);
          fan.rotateY(-ta + k * 0.45);
          meat.add(fan, "vc.gloss", { p: [end[0], 25e-4, end[2]] });
        }
        b.mark("grip", [end[0], 4e-3, end[2]], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, lift * 2, 0]);
      } else {
        const L = 0.24;
        const yc = 0.075;
        const fishR = (t) => 0.032 * Math.pow(Math.sin(PI * Math.min(1, 0.1 + t * 0.95)), 0.75) + 35e-4;
        const pts = [];
        for (let i = 0; i <= 6; i++) pts.push([-L / 2 + L * 0.82 * i / 6, yc + 3e-3 * Math.sin(PI * i / 6), 0]);
        const body = sweep(
          pts,
          (t) => {
            const r = fishR(t);
            return [r, r * 0.38 * (1 - 0.25 * t)];
          },
          { seg: 32, radial: 16, caps: "round", up: [0, 1, 0] }
        );
        meat.add(body, "vc.satin");
        const fin = (pts2, th) => {
          const g = extrude(polyShape(pts2), th, { bevel: th * 0.3 });
          g.translate(0, 0, -th / 2);
          return g;
        };
        const tx = -L / 2 + L * 0.82 - 4e-3;
        meat.add(fin([[0, -6e-3], [0.012, -4e-3], [0.042, -0.03], [0.034, 0], [0.042, 0.03], [0.012, 4e-3], [0, 6e-3]], 22e-4), "vc.satin", { p: [tx, yc + 2e-3, 0] });
        meat.add(fin([[-0.04, 0], [-0.03, 0.016], [0, 0.019], [0.03, 6e-3], [0.036, 0]], 18e-4), "vc.satin", { p: [0, yc + fishR(0.48) - 4e-3, 0] });
        meat.add(fin([[-0.018, 0], [0.012, -0.012], [0.026, -0.011], [0.024, 0]], 16e-4), "vc.satin", { p: [0.035, yc - fishR(0.62) + 4e-3, 0] });
        for (const sz of [-1, 1]) {
          const pec = ellipsoid(0.012, 5e-3, 12e-4, 10, 6);
          meat.add(pec, "vc.satin", { p: [-L / 2 + 0.05, yc - 8e-3, sz * 95e-4], r: [0, -sz * 0.35, -0.5] });
          const ez = sz * 74e-4;
          b.add(ellipsoid(52e-4, 52e-4, 16e-4, 12, 8), "eye.white", { p: [-L / 2 + 0.022, yc + 7e-3, ez], r: [0, -sz * 0.45, 0] });
          b.add(ellipsoid(26e-4, 26e-4, 12e-4, 10, 6), "ink", { p: [-L / 2 + 0.0215, yc + 7e-3, ez + sz * 11e-4], r: [0, -sz * 0.45, 0] });
        }
        const sx0 = -L / 2 - 0.16;
        const sx1 = L / 2 + 0.03;
        b.add(rod([sx0, yc, 0], [sx1, yc, 0], 55e-4, 45e-4, 8), "wood.raw");
        for (const x of [sx0 + 0.05, sx1 - 6e-3]) {
          b.add(rod([x, 0, 0], [x, yc - 0.012, 0], 55e-4, 5e-3, 8), "wood.raw");
          for (const s of [-1, 1]) b.add(rod([x, yc - 0.013, 0], [x + 3e-3, yc + 0.012, s * 0.011], 45e-4, 35e-4, 7), "wood.raw");
        }
        b.mark("grip", [sx0 + 0.02, yc, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, yc + 0.055, 0]);
      }
    }
  },
  friesCarton: {
    budget: "medium",
    desc: "Fast food sides: 12 cm red paper fries carton with arched panels and a star badge, fries poking out; a wire fries basket with a checked paper liner; an open nuggets box; or a paper soda cup with lid and striped straw. Fill 0..1 (fries / nuggets), cook state on fries and nuggets (pale .. golden .. overdone). Anchors grip, inside, top",
    category: "kitchen",
    tags: ["fries", "french fries", "chips", "carton", "fast food", "burger stand", "nuggets", "soda", "cup", "straw", "diner", "side", "basket", "order"],
    variants: SIDES,
    slots: { carton: "paint.primary" },
    anchors: ["grip", "inside", "top"],
    heroScale: 1.4,
    states: {
      fill: {
        desc: "how full: fries sink and thin out (nuggets disappear one by one)",
        default: 1,
        range: [0, 1],
        apply: (o, v) => {
          const f = clamp01(Number(v));
          const settle = o.userData.variant === "carton" ? 0.45 : 0;
          for (let i = 0; i < 6; i++) {
            const p = o.getObjectByName(`fries${i}`);
            if (!p) continue;
            p.visible = f > i / 6 + 0.02;
            p.scale.y = 1 - (1 - f) * settle;
          }
        }
      },
      cook: {
        desc: "fries / nuggets: 0 pale .. 0.5 golden .. 1 overdone",
        default: 0.5,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          const fp = friesPaint(t);
          const np = ramp(t, COOK.nugget);
          for (let i = 0; i < 6; i++) {
            if (o.userData.variant === "nuggets")
              repaint(o, `fries${i}`, (x, y, z) => {
                const n = noise3(x * 420, y * 420, z * 420, 7);
                return scale(np, 0.82 + 0.3 * n - (noise3(x * 900, y * 900, z * 900, 9) > 0.74 ? 0.18 : 0));
              });
            else repaint(o, `fries${i}`, fp);
          }
        }
      }
    },
    gallery: {
      half: { state: { fill: 0.45 } },
      pale: { state: { cook: 0.05 } },
      basket: { variant: "basket" },
      nuggets: { variant: "nuggets" },
      soda: { variant: "soda" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const carton = c.m("carton");
      if (v === "carton") {
        const rx = 0.046;
        const rz = 0.025;
        b.add(cartonGeo(rx, rz), carton);
        const k = (cartonTop(PI / 2) - 6e-3) / (CARTON_H - 6e-3);
        const zf = (y) => rz * table(CARTON_PROFILE.map(([r, yy]) => [yy, r]), 6e-3 + (y - 6e-3) / k);
        const sy = 0.056;
        const tilt = Math.atan((zf(sy + 5e-3) - zf(sy - 5e-3)) / 0.01);
        b.add(extrude(starShape(0.012, 5e-3, 5), 4e-4, { bevel: 15e-5 }), "paint.accent", { p: [0, sy, zf(sy) + 2e-4], r: [-tilt, 0, 0] });
        for (let gi = 0; gi < 6; gi++) {
          const part = b.part(`fries${gi}`, { p: [0, 68e-4, 0] });
          for (let i = 0; i < 4; i++) {
            const n = gi * 4 + i;
            const a = n * 2.39996;
            const rr = Math.sqrt((n + 0.5) / 24);
            const x = Math.cos(a) * rr * 0.022;
            const z = Math.sin(a) * rr * 85e-4;
            const len = 0.095 + rnd() * 0.03;
            part.add(fryGeo(len, rnd), "vc.matte", {
              p: [x * 0.75, rnd() * 0.01, z * 0.4],
              r: [z * 5 + (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.3, -x * 4 + (rnd() - 0.5) * 0.06]
            });
          }
        }
        b.mark("grip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("inside", [0, 7e-3, 0]);
        b.mark("top", [0, 0.145, 0]);
      } else if (v === "basket") {
        const H = 0.055;
        const r0 = 0.058;
        const r1 = 0.078;
        const wr = 16e-4;
        b.add(torus(r1, 28e-4, 6, 40), "metal.steel", { p: [0, H, 0], r: [PI / 2, 0, 0] });
        b.add(torus(r0, wr, 5, 32), "metal.steel", { p: [0, wr, 0], r: [PI / 2, 0, 0] });
        b.add(torus(lerp(r0, r1, 0.5), wr, 5, 36), "metal.steel", { p: [0, H * 0.5, 0], r: [PI / 2, 0, 0] });
        for (let i = 0; i < 18; i++) {
          const a = i / 18 * TAU;
          b.add(rod([Math.cos(a) * r0, wr, Math.sin(a) * r0], [Math.cos(a) * r1, H, Math.sin(a) * r1], wr, wr, 5), "metal.steel");
        }
        for (const s of [-1, 0, 1]) {
          const zz = s * r0 * 0.5;
          const hw = Math.sqrt(r0 * r0 - zz * zz);
          b.add(rod([-hw, wr, zz], [hw, wr, zz], wr, wr, 5), "metal.steel");
          b.add(rod([zz, wr, -hw], [zz, wr, hw], wr, wr, 5), "metal.steel");
        }
        const liner = [];
        for (let i = 0; i <= 5; i++) liner.push([lerp(r0 - 35e-4, r1 - 35e-4, i / 5), wr * 2 + (H - wr * 2) * (i / 5)]);
        liner.push([r1 - 2e-3, H + 0.01]);
        const lg = crease(shell(liner, 8e-4, wr * 2 + 8e-4, 48, 3e-4), 40);
        paint(
          lg,
          (x, y, z) => {
            const row = Math.floor((y - wr * 2) / ((H - wr * 2) / 5));
            if (y < wr * 2 + 12e-4) return 16052454;
            const cell = Math.floor((Math.atan2(z, x) + PI * 1.5) / TAU * 24) + row;
            return cell % 2 ? 14168106 : 16052454;
          },
          true
        );
        b.add(lg, "vc.matte");
        for (let gi = 0; gi < 6; gi++) {
          const part = b.part(`fries${gi}`);
          const yaw = gi * 1.05 + 0.3;
          const ly = wr * 2 + 8e-4 + 38e-4 + gi * 77e-4;
          const span = gi < 2 ? 0.024 : 0.034;
          for (let i = 0; i < 4; i++) {
            const off = (i - 1.5) * (gi < 2 ? 0.0105 : 0.0125) + (rnd() - 0.5) * 2e-3;
            const len = 0.056 + rnd() * 0.018;
            const along = (rnd() - 0.5) * 0.012;
            const g = fryGeo(len, rnd);
            g.translate(0, -len / 2, 0);
            g.rotateX(PI / 2);
            part.add(g, "vc.matte", {
              p: [Math.cos(yaw) * along - Math.sin(yaw) * off * (span / 0.034), ly, Math.sin(yaw) * along + Math.cos(yaw) * off * (span / 0.034)],
              r: [0, -yaw + PI / 2 + (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.05]
            });
          }
        }
        b.mark("grip", [r1, H, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("inside", [0, wr * 2 + 1e-3, 0]);
        b.mark("top", [0, H + 0.02, 0]);
      } else if (v === "nuggets") {
        const W = 0.055;
        const D = 0.04;
        const H = 0.045;
        const g = shell([[0.96, 0], [1, 4e-3], [1, H]], 0.018, 12e-4, 48, 5e-4);
        b.add(crease(squarify(g, W, D, 9), 40), carton);
        const lid = b.part("lid", { p: [0, H, -D], r: [-1.95, 0, 0] });
        lid.add(rbox(W * 2.02, 12e-4, D * 2.02, 5e-4), carton, { p: [0, 0, D] });
        lid.add(rbox(W * 2.02, 8e-3, 12e-4, 5e-4), carton, { p: [0, -4e-3, D * 2.01] });
        lid.add(extrude(starShape(0.012, 5e-3, 5), 1e-3, { bevel: 3e-4 }), "paint.accent", { p: [0, 9e-4, D], r: [-PI / 2, 0, 0] });
        for (const y of [6e-4, -6e-4]) {
          for (const zz of [6e-3, D * 2 - 6e-3]) lid.add(rod([-W * 0.98, y, zz], [W * 0.98, y, zz], 8e-4, 8e-4, 6), carton);
          for (const sx of [-1, 1]) lid.add(rod([sx * (W - 6e-3), y, 8e-3], [sx * (W - 6e-3), y, D * 2 - 8e-3], 7e-4, 7e-4, 6), carton);
        }
        const spots = [
          [-0.03, 9e-3, 0.014],
          [0, 9e-3, 0.016],
          [0.03, 9e-3, 0.013],
          [-0.028, 0.012, -0.014],
          [4e-3, 0.013, -0.015],
          [0.031, 0.011, -0.012]
        ];
        spots.forEach((p, i) => {
          const g2 = blob([0.015, 85e-4, 0.0115], { seed: 31 + i * 3, amp: 0.2, freq: 1.4, detail: 3, smoothDeg: 70 });
          deform(g2, (q) => {
            const crumb = noise3(q.x * 700, q.y * 700, q.z * 700, 5) - 0.5;
            q.multiplyScalar(1 + crumb * 0.09);
          });
          b.part(`fries${i}`).add(g2, "vc.matte", { p: [p[0], p[1] - 1e-3, p[2]], r: [i % 2 ? 0.25 : -0.15, i * 1.3, 0.1] });
        });
        b.mark("grip", [0, H * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("inside", [0, 13e-4, 0]);
        b.mark("top", [0, H, 0]);
      } else {
        const H = 0.15;
        b.add(lathe([[0, 0], [0.032, 0], [0.033, 3e-3], [0.046, H - 6e-3], [0.0475, H - 2e-3], [0.0475, H], [0, H]], 32, 45), carton);
        const band = [];
        for (let i = 0; i <= 3; i++) {
          const y = lerp(0.07, 0.1, i / 3);
          band.push([0.033 + 0.013 * (y - 3e-3) / (H - 9e-3) + 5e-4, y]);
        }
        b.add(lathe([band[0], ...band.map(([r, y]) => [r - 12e-4, y]), ...band.slice().reverse()].reverse(), 48, 0), "paint.white");
        b.add(lathe([[0, H - 3e-3], [0.049, H - 3e-3], [0.05, H + 1e-3], [0.048, H + 6e-3], [0.04, H + 8e-3], [0.012, H + 0.011], [0, H + 0.011]], 32, 50), "plastic.white");
        const straw = sweep(
          [
            [6e-3, H - 0.03, 4e-3],
            [0.012, H + 0.04, 8e-3],
            [0.016, H + 0.065, 0.01]
          ],
          35e-4,
          { seg: 16, radial: 10, caps: true, curve: "linear" }
        );
        b.add(paint(straw, (x, y) => Math.floor((y + x * 0.3) / 8e-3) % 2 ? 14168106 : 16184042, true), "vc.gloss");
        b.mark("grip", [0, H * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("inside", [0, 4e-3, 0]);
        b.mark("top", [0.016, H + 0.065, 0.01]);
      }
    }
  },
  cutlery: {
    desc: "Tableware lying flat, tips towards +Z: 20 cm dinner fork, table knife, dinner spoon, round soup spoon, teaspoon, 23 cm chopsticks on a ceramic rest, or a place setting (fork on a folded napkin, knife and spoon beside it). Material state steel / wood / plastic (auto: steel, bamboo chopsticks). Anchors grip (handle), tip (tines / blade / bowl)",
    category: "kitchen",
    tags: ["cutlery", "flatware", "silverware", "fork", "knife", "spoon", "teaspoon", "soup spoon", "chopsticks", "place setting", "napkin", "table", "restaurant", "eat"],
    variants: CUTLERY,
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 0, 1] },
    heroScale: 1.5,
    states: {
      material: {
        desc: "utensil material (auto = steel, chopsticks bamboo)",
        default: "auto",
        values: ["auto", "steel", "wood", "plastic"],
        apply: (o, v) => {
          const look = v === "auto" || !(String(v) in CUT_MAT) ? o.userData.variant === "chopsticks" ? "bamboo" : "metal.steel" : CUT_MAT[v];
          recolor(o, "utensil", look);
        }
      }
    },
    gallery: {
      knife: { variant: "knife" },
      spoon: { variant: "spoon", state: { material: "wood" } },
      soupSpoon: { variant: "soupSpoon" },
      teaspoon: { variant: "teaspoon", state: { material: "plastic" } },
      chopsticks: { variant: "chopsticks" },
      setting: { variant: "setting" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const u = b.part("utensil");
      const L = { fork: 0.2, knife: KNIFE_L, spoon: 0.128 + 0.05, soupSpoon: 0.128 + 0.044, teaspoon: (0.128 + 0.05) * 0.72 };
      const geo = (k) => k === "fork" ? forkGeo() : k === "knife" ? knifeGeo() : k === "soupSpoon" ? spoonGeo(0.021, 0.022, 0.011) : k === "teaspoon" ? spoonGeo(0.0195, 0.025, 85e-4, 0.72) : spoonGeo(0.0195, 0.025, 85e-4);
      if (v === "chopsticks") {
        const len2 = 0.23;
        const restZ = 0.165;
        const rb = 36e-4;
        const rt = 16e-4;
        const rAt = (z) => lerp(rb, rt, z / len2);
        const restTop = 0.0108;
        const slope = (restTop + rAt(restZ) - rb) / restZ;
        for (const s of [-1, 1]) {
          const x = s * 75e-4;
          const ze = 0.035;
          u.add(rod([x, rb, -len2 / 2], [x, rb + slope * len2, len2 / 2], rb, rt, 8), "metal.steel");
          b.add(rod([x, rb + slope * ze, ze - len2 / 2], [x, rb + slope * (ze + 4e-3), ze + 4e-3 - len2 / 2], rAt(ze) * 1.06, rAt(ze + 4e-3) * 1.06, 8), "lacquer.red");
        }
        const rest = sweep(
          [
            [-0.022, 0, 0],
            [0, 0, 0],
            [0.022, 0, 0]
          ],
          (t) => 58e-4 * (1 - 0.22 * Math.sin(PI * t)),
          { seg: 16, radial: 12, caps: "round" }
        );
        b.add(rest, "ceramic.celadon", { p: [0, 58e-4 * 0.92, restZ - len2 / 2], s: [1, 0.92, 1] });
        b.mark("grip", [0, rb + slope * 0.05, 0.05 - len2 / 2], gripRot([0, slope, 1], [0, 1, 0]));
        b.mark("tip", [0, rb + slope * len2, len2 / 2]);
        return;
      }
      if (v === "setting") {
        const nap = rboxN(0.13, 5e-3, 0.21, 2e-3, 4, 1, 6);
        b.add(nap, "fabric.secondary", { p: [-0.045, 25e-4, 0] });
        b.add(rboxN(0.13, 24e-4, 0.1, 11e-4, 4, 1, 3), "fabric.secondary", { p: [-0.045, 62e-4, 0.05] });
        const fork = geo("fork");
        u.add(fork, "metal.steel", { p: [-0.045, 74e-4, -0.1] });
        u.add(geo("knife"), "metal.steel", { p: [0.042, 0, -KNIFE_L / 2] });
        u.add(geo("spoon"), "metal.steel", { p: [0.08, 0, -0.095] });
        b.mark("grip", [-0.045, 0.01, -0.05], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("tip", [-0.045, 0.012, 0.1]);
        return;
      }
      const len = L[v] ?? 0.2;
      u.add(geo(v), "metal.steel", { p: [0, 0, -len / 2] });
      b.mark("grip", [0, 4e-3, -len / 2 + len * 0.25], gripRot([0, 0, 1], [0, 1, 0]));
      b.mark("tip", [0, 4e-3, v === "knife" ? len / 2 - 0.05 : len / 2 - (v === "fork" ? 0.02 : 0.025)]);
    }
  },
  rollingPin: {
    desc: "Rolling pin: 45 cm handled maple pin (barrel part `roller` spins on a steel axle), 50 cm French tapered pin, or a marble barrel with dark wood handles; plus a `dough` companion whose flatten state goes from a 9 cm ball (0) to a 37 cm rolled sheet (1) at constant volume. Anchors gripL / gripR, roller, top",
    category: "kitchen",
    tags: ["rolling pin", "pin", "dough", "pastry", "bakery", "pizza", "cookie", "baking", "roll", "marble", "french pin"],
    variants: PINS,
    anchors: ["gripL", "gripR", "roller", "top"],
    heroScale: 1.2,
    states: {
      flatten: {
        desc: "dough: 0 ball .. 1 rolled sheet (the roller / grip anchors follow)",
        default: 0,
        range: [0, 1],
        apply: (o, v) => {
          const m = o.getObjectByName("dough");
          if (!m) return;
          const t = clamp01(Number(v));
          m.geometry.dispose();
          m.geometry = doughGeo(t, Number(m.userData.seed ?? 1));
          m.geometry.computeBoundingBox();
          const bb = m.geometry.boundingBox;
          const set = (n, x, y) => o.getObjectByName(n)?.position.set(x, y, 0);
          set("roller", 0, bb.max.y);
          set("top", 0, bb.max.y);
          set("gripL", bb.min.x, bb.max.y * 0.5);
          set("gripR", bb.max.x, bb.max.y * 0.5);
        }
      },
      roll: {
        desc: "roller spin angle in turns (animate it while rolling)",
        default: 0,
        range: [0, 100],
        apply: (o, v) => {
          const r = o.getObjectByName("roller");
          if (r && o.userData.variant !== "dough") r.rotation.x = Number(v) * TAU;
        }
      }
    },
    gallery: {
      french: { variant: "french" },
      marble: { variant: "marble" },
      dough: { variant: "dough" },
      doughHalf: { variant: "dough", state: { flatten: 0.45 } },
      sheet: { variant: "dough", state: { flatten: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "dough") {
        const m = b.mesh("dough", doughGeo(0, c.seed), "vc.matte");
        m.userData.seed = c.seed;
        b.mark("roller", [0, 0.09, 0]);
        b.mark("top", [0, 0.09, 0]);
        b.mark("gripL", [-0.045, 0.045, 0], gripRot([0, 1, 0], [1, 0, 0]));
        b.mark("gripR", [0.045, 0.045, 0], gripRot([0, 1, 0], [-1, 0, 0]));
        return;
      }
      if (v === "french") {
        const L = 0.5;
        const pts = [[0, -L / 2], [75e-4, -L / 2], [0.0105, -L / 2 + 4e-3]];
        for (let i = 1; i < 14; i++) {
          const y = -L / 2 + L * i / 14;
          pts.push([0.0112 + 0.0128 * (1 - (2 * y / L) ** 2), y]);
        }
        pts.push([0.0105, L / 2 - 4e-3], [75e-4, L / 2], [0, L / 2]);
        const g = lathe(pts, 28, 40);
        g.rotateZ(-PI / 2);
        b.part("roller", { p: [0, 0.024, 0] }).add(grain(g, { axis: "x", scale: 34, strength: 0.14, seed: c.seed }), "wood.light");
        b.mark("gripL", [-0.17, 0.024, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("gripR", [0.17, 0.024, 0], gripRot([-1, 0, 0], [0, 1, 0]));
        b.mark("top", [0, 0.048, 0]);
        return;
      }
      const marble = v === "marble";
      const r = marble ? 0.032 : 0.03;
      const len = marble ? 0.25 : 0.26;
      const roller = b.part("roller", { p: [0, r, 0] });
      roller.add(barrel(len, r, marble ? "marble" : "wood", c.seed), marble ? "stone.marble" : "wood.light");
      if (marble) for (const s of [-1, 1]) roller.add(torus(r * 0.86, 22e-4, 6, 28), "metal.steel", { p: [s * (len / 2 + 5e-4), 0, 0], r: [0, PI / 2, 0] });
      b.add(rod([-len / 2 - 6e-3, r, 0], [len / 2 + 6e-3, r, 0], 55e-4, 55e-4, 10), "metal.steel");
      const hl = 0.088;
      for (const s of [-1, 1]) {
        const h = pinHandle(hl, 0.0145);
        if (s < 0) h.rotateY(PI);
        b.add(h, marble ? "wood.dark" : "wood.mid", { p: [s * (len / 2 + 3e-3), r, 0] });
      }
      const gx = len / 2 + 3e-3 + hl * 0.55;
      b.mark("gripL", [-gx, r, 0], gripRot([1, 0, 0], [0, 1, 0]));
      b.mark("gripR", [gx, r, 0], gripRot([-1, 0, 0], [0, 1, 0]));
      b.mark("top", [0, 2 * r, 0]);
    }
  },
  bakingTray: {
    budget: "medium",
    desc: "Bakeware: 40 x 30 cm aluminium sheet pan with a rolled rim, 12-cup muffin tin, loaf tin, 23 cm round cake tin or a wire cooling rack. States hot (heat-haze wisps) and greased (butter smears). Anchors gripL / gripR (rim ends), slot0..N (cookie spots, cups), surface",
    category: "kitchen",
    tags: ["baking tray", "sheet pan", "baking sheet", "muffin tin", "cupcake", "loaf tin", "cake tin", "cooling rack", "bakeware", "oven", "bakery", "cookies"],
    variants: BAKEWARE,
    anchors: ["gripL", "gripR", "slot0", "surface"],
    heroScale: 1.1,
    states: {
      hot: {
        desc: "straight from the oven: heat haze rises",
        default: false,
        apply: (o, v) => show(o, "haze", !!v)
      },
      greased: { desc: "buttered / greased surface", default: false, apply: (o, v) => vis(o, "grease", !!v) }
    },
    gallery: {
      hot: { state: { hot: true, greased: true } },
      muffin: { variant: "muffin" },
      loaf: { variant: "loaf", state: { greased: true } },
      cake: { variant: "cake" },
      rack: { variant: "rack" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const al = "metal.brushed";
      const haze = b.part("haze");
      const grease = b.part("grease");
      const wisps = (rx, rz, y) => {
        const n = rx > 0.15 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const x0 = (i / (n - 1) - 0.5) * rx * 1.1;
          const z0 = (rnd() - 0.5) * rz * 0.8;
          plume(haze, [x0, y, z0], 0.04 + rnd() * 0.012, 0.014, i + 1);
        }
      };
      const smears = (rx, rz, y, n) => {
        for (let i = 0; i < n; i++) {
          const along0 = rx > rz * 1.6;
          const cx = along0 ? (rnd() - 0.5) * rx * 0.4 : (n === 1 ? 0 : (i / (n - 1) - 0.5) * 1.5) * rx + (rnd() - 0.5) * rx * 0.2;
          const cz = along0 ? (n === 1 ? 0 : (i / (n - 1) - 0.5) * 1.4) * rz : (rnd() - 0.5) * rz * 1.2;
          const along = rx > rz * 1.6;
          const len = Math.min((along ? rx : rz) * 1.3, 0.05 + rnd() * 0.06);
          const ang = (along ? 0 : PI / 2) + (rnd() - 0.5) * 0.7;
          const pts = [];
          for (let k = 0; k <= 6; k++) {
            const t = k / 6 - 0.5;
            const wob = Math.sin(t * 5 + i) * 6e-3;
            pts.push([cx + Math.cos(ang) * len * t - Math.sin(ang) * wob, y, cz + Math.sin(ang) * len * t + Math.cos(ang) * wob]);
          }
          const w = 9e-3 + rnd() * 5e-3;
          const g = sweep(pts, (t) => [25e-5, w * (0.35 + 0.65 * Math.sin(PI * t))], { seg: 20, radial: 8, caps: "round", up: [0, 1, 0] });
          grease.add(col(g, i % 2 ? 15655088 : 15984836), "vc.gloss");
        }
      };
      if (v === "sheet" || v === "loaf") {
        const [rx, rz, H, flare, p] = v === "sheet" ? [0.2, 0.15, 0.025, 0.03, 14] : [0.13, 0.06, 0.07, 0.12, 9];
        b.add(pan(rx, rz, H, flare, p, v === "sheet" ? 6e-3 : 0.012), al);
        b.add(sweep(loop(rx + 12e-4, rz + 12e-4, H, p), 35e-4, { closed: true, seg: 96, radial: 8 }), al);
        if (v === "sheet") {
          b.add(sweep(loop(rx * (1 - flare) - 0.014, rz * (1 - flare) - 0.014, 12e-4, 16), () => [11e-4, 28e-4], { closed: true, seg: 96, radial: 8, up: [0, 1, 0] }), al);
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * (rx - 45e-4), H - 15e-4, sz * (rz - 45e-4)], [sx * (rx - 45e-4 - 6e-3), 3e-3, sz * (rz - 45e-4 - 6e-3)], 12e-4, 12e-4, 6), al);
        }
        b.mark("gripL", [-rx - 2e-3, H, 0], gripRot([0, 0, 1], [-1, 0, 0]));
        b.mark("gripR", [rx + 2e-3, H, 0], gripRot([0, 0, -1], [1, 0, 0]));
        b.mark("surface", [0, 12e-4, 0]);
        if (v === "sheet") {
          let i = 0;
          for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) b.mark(`slot${i++}`, [(k - 1.5) * 0.09, 12e-4, (r - 1) * 0.085]);
        } else b.mark("slot0", [0, 12e-4, 0]);
        wisps(rx, rz, 4e-3);
        smears(rx * (1 - flare) * 0.8, rz * (1 - flare) * 0.6, 15e-4, v === "sheet" ? 6 : 3);
      } else if (v === "muffin") {
        const W = 0.35;
        const D = 0.265;
        const py = 0.0305;
        const shape = new Shape();
        const hw = W / 2;
        const hd = D / 2;
        const rc = 0.02;
        shape.moveTo(-hw + rc, -hd);
        shape.lineTo(hw - rc, -hd);
        shape.quadraticCurveTo(hw, -hd, hw, -hd + rc);
        shape.lineTo(hw, hd - rc);
        shape.quadraticCurveTo(hw, hd, hw - rc, hd);
        shape.lineTo(-hw + rc, hd);
        shape.quadraticCurveTo(-hw, hd, -hw, hd - rc);
        shape.lineTo(-hw, -hd + rc);
        shape.quadraticCurveTo(-hw, -hd, -hw + rc, -hd);
        const cups = [];
        for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) cups.push([(k - 1.5) * 0.08, (r - 1) * 0.08]);
        for (const [x, z] of cups) {
          const h = new Shape();
          h.absarc(x, z, 0.0335, 0, TAU, true);
          shape.holes.push(h);
        }
        const plate = extrude(shape, 2e-3, { bevel: 5e-4, bevelSegs: 1, curveSegs: 12 });
        plate.rotateX(PI / 2);
        b.add(plate, al, { p: [0, py, 0] });
        b.add(sweep(loop(hw + 1e-3, hd + 1e-3, py, 16), 4e-3, { closed: true, seg: 96, radial: 8 }), al);
        cups.forEach(([x, z], i) => {
          b.add(crease(shell([[0.0245, 0], [0.0253, 2e-3], [0.034, py]], 8e-4, 8e-4, 16), 40), al, { p: [x, 0, z] });
          b.mark(`slot${i}`, [x, 9e-4, z]);
          grease.add(col(ellipsoid(0.012, 4e-4, 9e-3, 12, 4), 15983270), "vc.gloss", { p: [x + 2e-3, 9e-4, z], r: [0, rnd() * PI, 0] });
        });
        b.mark("gripL", [-hw - 4e-3, py, 0], gripRot([0, 0, 1], [-1, 0, 0]));
        b.mark("gripR", [hw + 4e-3, py, 0], gripRot([0, 0, -1], [1, 0, 0]));
        b.mark("surface", [0, py + 15e-4, 0]);
        wisps(hw, hd, py);
      } else if (v === "cake") {
        const R = 0.115;
        const H = 0.05;
        b.add(crease(shell([[R - 3e-3, 0], [R - 25e-4, 2e-3], [R, H]], 11e-4, 11e-4, 64), 40), al);
        b.add(torus(R + 12e-4, 28e-4, 8, 64), al, { p: [0, H, 0], r: [PI / 2, 0, 0] });
        b.mark("gripL", [-R - 3e-3, H, 0], gripRot([0, 0, 1], [-1, 0, 0]));
        b.mark("gripR", [R + 3e-3, H, 0], gripRot([0, 0, -1], [1, 0, 0]));
        b.mark("surface", [0, 11e-4, 0]);
        b.mark("slot0", [0, 11e-4, 0]);
        wisps(R * 0.7, R * 0.7, 3e-3);
        smears(R * 0.55, R * 0.45, 15e-4, 3);
      } else {
        const rx = 0.2;
        const rz = 0.125;
        const y = 0.02;
        const st2 = "metal.steel";
        b.add(sweep(loop(rx, rz, y, 24, 128), 24e-4, { closed: true, seg: 192, radial: 6 }), st2);
        for (let k = -2; k <= 2; k++) b.add(rod([k * 0.07, y - 12e-4, -rz], [k * 0.07, y - 12e-4, rz], 16e-4, 16e-4, 5), st2);
        for (let i2 = 1; i2 < 20; i2++) {
          const z = -rz + 2 * rz * i2 / 20;
          b.add(rod([-rx + 1e-3, y + 16e-4, z], [rx - 1e-3, y + 16e-4, z], 11e-4, 11e-4, 6), st2);
        }
        for (const s of [-1, 1]) {
          const x = s * (rx - 0.03);
          b.add(sweep([[x, y - 12e-4, -rz + 4e-3], [x, 28e-4, -rz + 0.02], [x, 28e-4, rz - 0.02], [x, y - 12e-4, rz - 4e-3]], 28e-4, { curve: "linear", seg: 32, radial: 8, caps: "round" }), st2);
          for (const sz of [-1, 1]) b.add(cyl(45e-4, 35e-4, 10), "rubber.black", { p: [x, 0, sz * (rz - 0.035)] });
        }
        b.mark("gripL", [-rx, y, 0], gripRot([0, 0, 1], [-1, 0, 0]));
        b.mark("gripR", [rx, y, 0], gripRot([0, 0, -1], [1, 0, 0]));
        b.mark("surface", [0, y + 23e-4, 0]);
        let i = 0;
        for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) b.mark(`slot${i++}`, [(k - 1.5) * 0.09, y + 23e-4, (r - 1) * 0.075]);
        wisps(rx, rz, y);
      }
    }
  },
  strainer: {
    desc: "Kitchen draining tools: ramen tebo (14 cm mesh cone on a long handle), 26 cm perforated steel colander with a foot ring and loop handles, 20 cm fine-mesh sieve, or a wire spider skimmer on a bamboo handle. Fill 0..1 (noodles, pasta, peas or fries inside), cooked 0..1 (raw pale > cooked golden) and dripping (water beads and a puddle). Anchors grip, inside",
    budget: "medium",
    category: "kitchen",
    tags: ["strainer", "colander", "sieve", "tebo", "noodle basket", "spider", "skimmer", "drain", "pasta", "ramen", "mesh", "wash"],
    variants: STRAINERS,
    anchors: ["grip", "inside"],
    heroScale: 1.2,
    states: {
      fill: {
        desc: "contents: 0 empty .. 1 full",
        default: 0.7,
        range: [0, 1],
        apply: (o, v) => {
          const f = clamp01(Number(v));
          const p = o.getObjectByName("fill");
          if (!p) return;
          p.visible = f > 0.02;
          p.scale.setScalar(Math.max(0.05, Math.pow(f, 0.6)));
        }
      },
      dripping: { desc: "water beads underneath and a puddle", default: false, apply: (o, v) => vis(o, "drips", !!v) },
      cooked: {
        desc: "contents 0 raw (pale, dry) .. 1 cooked (golden, glossy): v96, so raw and cooked noodles no longer look the same",
        default: 1,
        range: [0, 1],
        apply: (o, v) => {
          const p = o.getObjectByName("fill");
          if (!p) return;
          const t = clamp01(Number(v));
          p.traverse((m) => {
            if (!m.isMesh || t >= 1 && !m.userData.ownMat) return;
            if (!m.userData.ownMat) {
              m.material = m.material.clone();
              m.userData.ownMat = true;
            }
            m.material.color.setRGB(1.06 - 0.06 * t, 1.08 - 0.08 * t, 1.38 - 0.38 * t);
          });
        }
      }
    },
    gallery: {
      dripping: { state: { dripping: true } },
      raw: { state: { cooked: 0 } },
      colander: { variant: "colander" },
      sieve: { variant: "sieve", state: { fill: 0.5 } },
      spider: { variant: "spider" },
      empty: { variant: "colander", state: { fill: 0 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const st2 = "metal.steel";
      const drips = b.part("drips");
      const fillMound = (rIn, y0, y1, hex, kind) => {
        const part = b.part("fill", { p: [0, y0, 0] });
        const pts = [[0, 0]];
        for (let i = 0; i <= 6; i++) {
          const y = (y1 - y0) * (i / 6);
          pts.push([rIn(y0 + y) - 2e-3, y]);
        }
        const rt = rIn(y1) - 2e-3;
        const dome = (y1 - y0) * 0.22;
        pts.push([rt * 0.7, y1 - y0 + dome * 0.55], [rt * 0.36, y1 - y0 + dome * 0.9], [0, y1 - y0 + dome]);
        const g = lathe(pts, 40, 0);
        deform(g, (p) => {
          if (p.y > (y1 - y0) * 0.6) p.y += (noise3(p.x * 90, 1.1, p.z * 90, 7) - 0.5) * 6e-3;
        });
        const base = new Color(hex);
        const gp = paint(
          crease(g, 55),
          (x, y, z) => {
            if (kind === "peas") return scale(base, noise3(x * 500, y * 500, z * 500, 3) > 0.55 ? 1.08 : 0.86);
            const sx = Math.sin((x * 0.7 + z * 0.7) * (kind === "noodle" ? 600 : 260) + Math.sin(z * 150) * 2);
            return scale(base, 0.86 + 0.14 * (sx > 0.1 ? 1 : 0));
          },
          true
        );
        part.add(gp, kind === "peas" ? "vc.gloss" : "vc.satin");
        return part;
      };
      const beads = (rOut, ys, puddleY, puddleR) => {
        drips.add(cyl(puddleR, 12e-4, 28), "liquid.water", { p: [0, puddleY, 0] });
        ys.forEach((y, i) => {
          const a = i / ys.length * TAU + 0.4;
          const r = rOut(y);
          drips.add(ellipsoid(28e-4, 45e-4, 28e-4, 8, 6), "liquid.water", { p: [Math.cos(a) * (r + 12e-4), y - 2e-3, Math.sin(a) * (r + 12e-4)] });
        });
      };
      if (v === "tebo") {
        const H = 0.12;
        const R = 0.07;
        const rOut = (y) => 4e-3 + (R - 4e-3) * Math.pow(y / H, 0.8);
        const prof = outline(rOut, 4e-4, H, 18, 1.2);
        b.add(meshShell(prof, 12e-4, 64, "mesh"), "vc.satin");
        b.add(torus(R + 6e-4, 26e-4, 6, 40), st2, { p: [0, H, 0], r: [PI / 2, 0, 0] });
        b.add(cyl(55e-4, 6e-3, 12), st2, { p: [0, 0, 0] });
        const dir = [Math.cos(0.45), Math.sin(0.45), 0];
        const a0 = [R - 2e-3, H, 0];
        const a1 = [a0[0] + dir[0] * 0.17, a0[1] + dir[1] * 0.17, 0];
        const a2 = [a1[0] + dir[0] * 0.13, a1[1] + dir[1] * 0.13, 0];
        b.add(rod(a0, a1, 4e-3, 4e-3, 8), st2);
        b.add(rod([rOut(H - 0.035) - 1e-3, H - 0.035, 0], [a0[0] + dir[0] * 0.06, a0[1] + dir[1] * 0.06, 0], 28e-4, 28e-4, 6), st2);
        b.add(rod([a1[0] - dir[0] * 0.01, a1[1] - dir[1] * 0.01, 0], a2, 0.011, 0.012, 14), "wood.mid");
        b.add(sphere(0.012, 12, 8), "wood.mid", { p: a2 });
        const gm = [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2, 0];
        b.mark("grip", gm, gripRot([-dir[0], -dir[1], 0], [0, 1, 0]));
        b.mark("inside", [0, 4e-3, 0]);
        fillMound((y) => rOut(y) - 12e-4, 12e-4, H * 0.82, 15915404, "noodle");
        beads(rOut, [0.012, 0.02, 0.03, 0.016], 0, 0.035);
      } else if (v === "colander") {
        const H = 0.11;
        const foot = 0.012;
        const rOut = (y) => 0.075 + 0.055 * (1 - (1 - y / H) ** 2);
        const prof = outline(rOut, 0, H, 16);
        b.add(meshShell(prof, 14e-4, 72, "holes", [6e-3, H * 0.86]), "vc.satin", { p: [0, foot, 0] });
        b.add(lathe([[0.062, 0], [0.071, 0], [0.074, foot + 3e-3], [0.066, foot + 3e-3], [0.062, 0]], 40, 40), st2);
        b.add(torus(0.1305, 3e-3, 6, 56), st2, { p: [0, foot + H, 0], r: [PI / 2, 0, 0] });
        for (const s of [-1, 1]) b.add(torus(0.022, 42e-4, 8, 20, PI), st2, { p: [s * 0.124, foot + H - 0.012, 0], r: [0, s > 0 ? 0 : PI, -PI / 2] });
        b.mark("grip", [0.15, foot + H - 0.012, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("inside", [0, foot + 15e-4, 0]);
        fillMound((y) => rOut(y - foot) - 14e-4, foot + 15e-4, foot + H * 0.7, 15781754, "pasta");
        beads((y) => rOut(y - foot), [foot + 0.01, foot + 0.018, foot + 8e-3, foot + 0.025, foot + 0.014], 0, 0.11);
      } else if (v === "sieve") {
        const R = 0.1;
        const rOut = (y) => Math.sqrt(Math.max(0, R * R - (R - y) ** 2));
        const prof = outline(rOut, 6e-4, R, 16, 1.4);
        b.add(meshShell(prof, 1e-3, 72, "mesh"), "vc.satin");
        b.add(torus(R + 8e-4, 3e-3, 6, 56), st2, { p: [0, R, 0], r: [PI / 2, 0, 0] });
        b.add(rbox(0.19, 4e-3, 0.018, 18e-4), st2, { p: [R + 0.09, R + 0.012, 0], r: [0, 0, 0.12] });
        b.add(rbox(0.04, 4e-3, 0.016, 18e-4), st2, { p: [-R - 0.012, R + 2e-3, 0], r: [0, 0, -0.12] });
        b.add(cyl(8e-3, 4e-3, 10), "rubber.black", { p: [0, 0, 0] });
        b.mark("grip", [R + 0.13, R + 0.019, 0], gripRot([-1, -0.12, 0], [0, 1, 0]));
        b.mark("inside", [0, 2e-3, 0]);
        fillMound((y) => rOut(y) - 1e-3, 16e-4, R * 0.55, 7779400, "peas");
        beads(rOut, [6e-3, 0.012, 0.01, 0.018], 0, 0.05);
      } else {
        const R = 0.072;
        const D = 0.026;
        const dish = (r) => D * (r / R) ** 2;
        const sp = [];
        const turns = 5;
        for (let i = 0; i <= 160; i++) {
          const t = i / 160;
          const a = t * turns * TAU;
          const r = 6e-3 + (R - 8e-3) * t;
          sp.push([Math.cos(a) * r, dish(r) + 13e-4, Math.sin(a) * r]);
        }
        b.add(sweep(sp, 12e-4, { seg: 200, radial: 4, caps: true }), st2);
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU;
          const pts = [];
          for (let i = 0; i <= 6; i++) {
            const r = R * i / 6;
            pts.push([Math.cos(a) * r, dish(r) + 13e-4, Math.sin(a) * r]);
          }
          b.add(sweep(pts, 14e-4, { seg: 12, radial: 4, caps: true }), st2);
        }
        b.add(torus(R, 22e-4, 6, 48), st2, { p: [0, D + 13e-4, 0], r: [PI / 2, 0, 0] });
        const dir = [Math.cos(0.26), Math.sin(0.26), 0];
        const a0 = [R, D + 13e-4, 0];
        const a1 = [a0[0] + dir[0] * 0.06, a0[1] + dir[1] * 0.06, 0];
        const a2 = [a1[0] + dir[0] * 0.28, a1[1] + dir[1] * 0.28, 0];
        b.add(rod(a0, [a1[0] + dir[0] * 0.01, a1[1] + dir[1] * 0.01, 0], 3e-3, 3e-3, 6), st2);
        b.add(rod(a1, [a1[0] + dir[0] * 0.02, a1[1] + dir[1] * 0.02, 0], 0.0105, 0.0105, 12), st2);
        b.add(rod([a1[0] + dir[0] * 0.02, a1[1] + dir[1] * 0.02, 0], a2, 95e-4, 95e-4, 10), "bamboo");
        for (const t of [0.35, 0.7]) b.add(torus(99e-4, 12e-4, 4, 14), "bamboo", { p: [a1[0] + dir[0] * 0.28 * t, a1[1] + dir[1] * 0.28 * t, 0], r: [0, PI / 2, 0.26] });
        b.mark("grip", [a1[0] + dir[0] * 0.2, a1[1] + dir[1] * 0.2, 0], gripRot([-dir[0], -dir[1], 0], [0, 1, 0]));
        b.mark("inside", [0, 3e-3, 0]);
        const part = b.part("fill", { p: [0, 2e-3, 0] });
        for (let i = 0; i < 14; i++) {
          const a = i * 2.39996;
          const r = 0.034 * Math.sqrt((i + 0.5) / 14);
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          part.add(col(cbox(75e-4, 75e-4, 0.06, 18e-4), i % 3 ? 15249480 : 14458944), "vc.matte", { p: [x, dish(Math.hypot(x, z)) + 4e-3 + (i > 8 ? 6e-3 : 0), z], r: [(rnd() - 0.5) * 0.3, a + PI / 2, (rnd() - 0.5) * 0.2] });
        }
        beads(dish, [], 0, 0.04);
        drips.add(ellipsoid(3e-3, 45e-4, 3e-3, 8, 6), "liquid.water", { p: [0.01, 5e-4, 4e-3] });
      }
    }
  },
  blender: {
    budget: "medium",
    desc: "Countertop blender, 42 cm: base with buttons and a speed dial, 1.5 L glass jug (detachable `jug` part with handle, measuring marks, lid, cross blade) or a smoothie-bar blender, or a hand / stick blender. States fill 0..1 (drink slot colour), lid, running (blade turned, vortex in the drink, slight wobble), speed. Anchors jug, grip (jug handle / wand), lid, button0..N",
    category: "kitchen",
    tags: ["blender", "smoothie", "mixer", "jug", "juice", "mocktail", "bar", "cafe", "kitchen", "appliance", "stick blender", "hand blender"],
    variants: BLENDERS,
    slots: { body: "plastic.white", drink: "food.strawberry" },
    anchors: ["grip", "button0", "button1"],
    heroScale: 1.1,
    states: {
      fill: { desc: "drink level 0..1", default: 0.55, range: [0, 1], apply: (o, v) => refreshBlender(o, st(o, "fill", v)) },
      lid: { desc: "lid on the jug", default: true, apply: (o, v) => refreshBlender(o, st(o, "lid", v)) },
      running: { desc: "motor running: blade turned, vortex, wobble", default: false, apply: (o, v) => refreshBlender(o, st(o, "running", v)) },
      speed: { desc: "speed 0..1 (dial, vortex depth)", default: 0.5, range: [0, 1], apply: (o, v) => refreshBlender(o, st(o, "speed", v)) }
    },
    gallery: {
      running: { state: { running: true, speed: 1, fill: 0.7 } },
      noLid: { state: { lid: false, fill: 0.3 } },
      smoothie: { variant: "smoothie" },
      stick: { variant: "stick" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "stick") {
        const body2 = c.m("body");
        b.add(
          lathe(
            [
              [0, 0.19],
              [0.024, 0.19],
              [0.028, 0.205],
              [0.027, 0.26],
              [0.0235, 0.3],
              [0.0265, 0.355],
              [0.026, 0.385],
              [0.017, 0.398],
              [0, 0.4]
            ],
            28,
            45
          ),
          body2
        );
        b.add(lathe([[0.0238, 0.268], [0.0262, 0.27], [0.0247, 0.3], [0.0272, 0.335], [0.0248, 0.337], [0.0222, 0.3], [0.0238, 0.268]], 28, 45), "rubber.grip");
        b.add(lathe([[0, 0.04], [0.0125, 0.04], [0.0125, 0.19], [0, 0.19]], 18, 40), "metal.steel");
        b.add(lathe([[0, 0.034], [0.012, 0.034], [0.022, 0.031], [0.0262, 0.028], [0.029, 0.03], [0.026, 0.038], [0.016, 0.046], [0.0125, 0.052], [0, 0.052]], 28, 45), "metal.steel");
        b.add(torus(0.0312, 19e-4, 8, 40), "metal.steel", { p: [0, 22e-4, 0], r: [PI / 2, 0, 0] });
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * TAU + PI / 4;
          const leg = [];
          for (let i = 0; i <= 4; i++) {
            const t = i / 4;
            const r = lerp(0.0278, 0.0312, Math.sin(PI / 2 * t));
            leg.push([Math.cos(a) * r, lerp(0.0295, 22e-4, t), Math.sin(a) * r]);
          }
          b.add(sweep(leg, () => [21e-4, 58e-4], { seg: 10, radial: 8, caps: "round", up: [Math.cos(a), 0, Math.sin(a)] }), "metal.steel");
        }
        const blade2 = b.part("blade", { p: [0, 0.014, 0] });
        blade2.add(rod([0, -2e-3, 0], [0, 0.021, 0], 3e-3, 3e-3, 8), "metal.steel");
        blade2.add(cyl(45e-4, 4e-3, 10), "metal.steel", { p: [0, -2e-3, 0] });
        for (let k = 0; k < 2; k++) blade2.add(rbox(0.042, 12e-4, 8e-3, 5e-4), "metal.steel", { r: [0, k * PI * 0.5, k ? 0.25 : -0.25] });
        const zf = (y) => table([[0.3, 0.0235], [0.355, 0.0265], [0.385, 0.026]], y);
        for (const [i, y] of [
          [0, 0.37],
          [1, 0.348]
        ])
          button(b.at({ p: [0, y, zf(y) - 2e-3] }), { r: 55e-4, look: i ? "plastic.grey" : "plastic.primary", base: "plastic.dark", ring: false, name: `button${i}` });
        b.add(cyl(0.011, 5e-3, 20), "plastic.grey", { p: [0, 0.397, 0] });
        b.add(rbox(0.012, 25e-4, 3e-3, 1e-3), "paint.primary", { p: [4e-3, 0.402, 0] });
        b.add(sweep([[0, 0.37, -0.022], [0, 0.385, -0.036], [0, 0.39, -0.06]], (t) => 55e-4 - 2e-3 * t, { seg: 12, radial: 10, caps: true }), "rubber.black");
        b.mark("grip", [0, 0.31, 0], gripRot([0, -1, 0], [0, 0, 1]));
        b.mark("top", [0, 0.402, 0]);
        return;
      }
      const smoothie = v === "smoothie";
      const body = c.m("body", smoothie ? "plastic.dark" : "plastic.white");
      const bh = smoothie ? 0.13 : 0.12;
      const bx = smoothie ? 0.09 : 0.085;
      const base = lathe([[0, 0], [0.96, 0], [1, 8e-3], [1, 0.022], [0.87, bh - 0.01], [0.82, bh], [0, bh]], 48, 0);
      b.add(crease(squarify(base, bx, bx, 4), 40), body);
      const slope = Math.atan(bx * 0.13 / (bh - 0.032));
      const py = bh * 0.48;
      const pz = bx * (1 - 0.13 * (py - 0.022) / (bh - 0.032));
      const panel = b.at({ p: [0, py, pz], r: [-slope, 0, 0] });
      panel.add(rbox(0.13, 0.05, 6e-3, 2e-3), smoothie ? "plastic.grey" : "plastic.dark");
      const xs = smoothie ? [-0.05, -0.03, 0.03, 0.05] : [-0.048, -0.03, 0.03, 0.048];
      xs.forEach((x, i) => button(panel.at({ p: [x, 0, 25e-4] }), { r: 65e-4, look: i === 3 ? "plastic.primary" : "plastic.white", base: "plastic.grey", ring: false, square: true, name: `button${i}` }));
      knob(panel.at({ p: [0, 0, 3e-3] }), { r: 0.016, look: "metal.brushed", pointer: "paint.primary", name: "dial", skirt: "plastic.grey" });
      const jug = b.part("jug", { p: [0, bh, 0] });
      jug.add(crease(squarify(lathe([[0, 0], [0.92, 0], [0.95, 4e-3], [0.95, 0.026], [0, 0.026]], 32, 0), 0.06, 0.06, 4), 40), smoothie ? "plastic.dark" : "plastic.dark");
      const JH = smoothie ? 0.25 : 0.24;
      const jx = smoothie ? 0.06 : 0.066;
      const jp = smoothie ? 6 : 3.2;
      const outerN = [
        [0.72, 0],
        [0.74, 4e-3],
        [0.84, JH * 0.45],
        [1, JH]
      ];
      const jg = shell(outerN, 0.035, 0.014, 48, 1e-3);
      jug.add(crease(squarify(jg, jx, jx, jp), 40), "glass.clear", { p: [0, 0.024, 0] });
      const rN = (y) => table(outerN.map(([r, yy]) => [yy, r]), y);
      jug.add(
        sweep(
          [
            [jx * rN(JH - 0.02) - 4e-3, 0.024 + JH - 0.02, 0],
            [jx + 0.04, 0.024 + JH - 0.03, 0],
            [jx + 0.05, 0.024 + JH * 0.6, 0],
            [jx + 0.03, 0.024 + JH * 0.3, 0],
            [jx * rN(JH * 0.22) - 4e-3, 0.024 + JH * 0.22, 0]
          ],
          (t) => [0.016, 0.011 + 2e-3 * Math.sin(PI * t)],
          { seg: 28, radial: 12, caps: true, up: [0, 0, 1] }
        ),
        "plastic.dark"
      );
      for (const yy of [JH - 0.02, JH * 0.22]) {
        jug.add(rbox(0.016, 0.026, 0.024, 5e-3), "plastic.dark", { p: [jx * rN(yy) + 2e-3, 0.024 + yy, 0] });
      }
      jug.mark("grip", [jx + 0.045, 0.024 + JH * 0.55, 0], gripRot([0, 1, 0], [-1, 0, 0]));
      for (let i = 0; i < 6; i++) {
        const y = JH * (0.3 + i * 0.11);
        const z = jx * rN(y) + 4e-4;
        const tilt = Math.atan(jx * (rN(y + 5e-3) - rN(y - 5e-3)) / 0.01);
        jug.add(rbox(i % 2 ? 0.01 : 0.018, 12e-4, 8e-4, 3e-4), "paint.white", { p: [-0.02, 0.024 + y, z], r: [-tilt, 0, 0] });
      }
      const lid = jug.part("lid", { p: [0, 0.024 + JH + 1e-3, 0] });
      lid.add(crease(squarify(lathe([[0, 0], [1.03, 0], [1.03, 0.012], [0.92, 0.016], [0, 0.016]], 40, 0), jx, jx, jp), 40), "rubber.black");
      lid.add(cyl(0.022, 0.014, 20), "plastic.dark", { p: [0, 0.015, 0] });
      const blade = jug.part("blade", { p: [0, 0.024 + 0.014 + 6e-3, 0] });
      blade.add(cyl(9e-3, 0.012, 14), "metal.steel", { p: [0, -6e-3, 0] });
      for (let k = 0; k < 4; k++) {
        const a = k / 4 * TAU;
        blade.add(rbox(0.036, 12e-4, 8e-3, 5e-4), "metal.steel", { p: [Math.cos(a) * 0.018, 4e-3 + (k % 2 ? 3e-3 : 0), -Math.sin(a) * 0.018], r: [k % 2 ? 0.3 : -0.3, a, k % 2 ? 0.25 : -0.2] });
      }
      const prof = outerN.filter(([, y]) => y >= 0.014).map(([r, y]) => [0.024 + y, r - 0.035 - 0.012]);
      prof.unshift([0.024 + 0.014, rN(0.014) - 0.035 - 0.012]);
      const jd = { y0: 0.024 + 0.0142, yMax: 0.024 + JH * 0.92, prof, rx: jx, p: jp };
      const dm = jug.mesh("drink", drinkGeo(jd, 0.5, 0), c.m("drink", smoothie ? "food.mint" : "food.strawberry"));
      dm.castShadow = false;
      const sw = jug.mesh("swirl", swirlGeo(jd, 0.5, 0.02), "paint.white");
      sw.castShadow = false;
      sw.visible = false;
      jug.part("blur", { p: [0, 0.024 + 0.014 + 0.0105, 0] }).add(cyl(0.024, 15e-4, 28), "steam");
      b.p.g.userData.jug = jd;
    }
  },
  deepFryer: {
    budget: "large",
    desc: "Deep fryer: 45 cm commercial countertop fryer (two oil wells, two wire baskets with long handles hanging on a back rail or lowered into the oil, control knobs and heat lamps) or a home fryer with a hinged windowed lid and one basket. States lit (lamps, heat), bubbling oil, basket0 / basket1 lowered 0..1, lid (home) open 0..1. Anchors basket0 / basket1 (parts), grip / grip0 / grip1, inside0 / inside1, surface (oil)",
    category: "kitchen",
    tags: ["deep fryer", "fryer", "fry station", "fries", "oil", "basket", "burger stand", "fast food", "restaurant", "kitchen", "appliance"],
    variants: FRYERS,
    slots: { body: "metal.brushed" },
    anchors: ["basket0", "grip", "grip0", "inside0", "surface"],
    states: {
      lit: {
        desc: "heating: lamps glow",
        default: true,
        apply: (o, v) => {
          for (const n of ["lamp0", "lamp1"]) recolor(o, n, v ? "glow.hot" : "plastic.grey");
          for (const n of ["oil0", "oil1"])
            repaint(o, n, (x, _y, z) => {
              const k = noise3(x * 60, 0.2, z * 60, 3);
              return v ? scale(14196786, 0.9 + 0.12 * k + (noise3(x * 220, 1, z * 220, 6) > 0.8 ? 0.12 : 0)) : scale(10122278, 0.86 + 0.06 * k);
            });
          vis(o, "bubbles", !!v && !!o.userData.states?.bubbling);
        }
      },
      bubbling: {
        desc: "oil bubbling (only while lit)",
        default: true,
        apply: (o, v) => vis(o, "bubbles", !!v && o.userData.states?.lit !== false)
      },
      basket0: { desc: "basket 0: 0 hanging up to drain .. 1 lowered into the oil", default: 1, range: [0, 1], apply: (o, v) => setBasket(o, 0, Number(v)) },
      basket1: { desc: "basket 1: 0 hanging up to drain .. 1 lowered into the oil", default: 0, range: [0, 1], apply: (o, v) => setBasket(o, 1, Number(v)) },
      lid: {
        desc: "home fryer lid: 0 closed .. 1 open",
        default: 1,
        range: [0, 1],
        apply: (o, v) => {
          const l = o.getObjectByName("lid");
          if (l) l.rotation.x = -1.75 * clamp01(Number(v));
        }
      }
    },
    gallery: {
      off: { state: { lit: false, basket0: 0, basket1: 0 } },
      frying: { state: { basket0: 1, basket1: 1 } },
      home: { variant: "home" },
      homeClosed: { variant: "home", state: { lid: 0, lit: false } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const body = c.m("body");
      const oil = (name, w, d, y, x) => {
        const g = rboxN(w, 4e-3, d, 15e-4, 6, 1, 6);
        b.part(name).add(
          paint(g, (px, _py, pz) => scale(13933098, 0.9 + 0.12 * noise3(px * 60, 0.2, pz * 60, 3))),
          "vc.gloss",
          { p: [x, y - 2e-3, 0] }
        );
      };
      const bubbles = b.part("bubbles");
      const bubbleSet = (x, w, d, y, z0 = 0) => {
        for (let i = 0; i < 16; i++) {
          const r = 3e-3 + rnd() * 4e-3;
          bubbles.add(col(sphere(r, 8, 5).scale(1, 0.6, 1), 15779936), "vc.gloss", { p: [x + (rnd() - 0.5) * w * 0.85, y - r * 0.15, z0 + (rnd() - 0.5) * d * 0.85] });
        }
      };
      if (v === "home") {
        const rx = 0.16;
        const rz = 0.13;
        const H = 0.19;
        const g = shell([[0.97, 0], [1, 0.012], [1, H]], 0.09, 0.06, 56, 2e-3);
        b.add(crease(squarify(g, rx, rz, 5), 40), c.m("body", "plastic.white"));
        const oy = 0.13;
        const og = lathe([[0, oy - 6e-3], [0.912, oy - 6e-3], [0.912, oy], [0.6, oy], [0.3, oy], [0, oy]], 56, 0);
        b.part("oil0").add(paint(crease(squarify(og, rx, rz, 5), 50), (x, _y, z) => scale(13933098, 0.9 + 0.12 * noise3(x * 60, 0.2, z * 60, 3))), "vc.gloss");
        b.mark("surface", [0, oy, 0]);
        bubbleSet(0, rx * 1.5, rz * 1.4, oy);
        const lid = b.part("lid", { p: [0, H, -rz] });
        lid.add(crease(squarify(lathe([[0, 0], [1.02, 0], [1.02, 0.01], [0.9, 0.024], [0, 0.027]], 48, 0), rx, rz, 5), 40), c.m("body", "plastic.white"), { p: [0, 0, rz] });
        lid.add(rbox(0.158, 3e-3, 0.108, 15e-4), "plastic.dark", { p: [0, 0.0262, rz + 0.01] });
        lid.add(rbox(0.15, 4e-3, 0.1, 2e-3), "glass.tinted", { p: [0, 0.0272, rz + 0.01] });
        lid.add(rbox(0.06, 0.012, 0.016, 4e-3), "plastic.dark", { p: [0, 0.01, 2 * rz + 6e-3] });
        lid.add(rbox(0.2, 24e-4, 0.17, 1e-3), "plastic.grey", { p: [0, -8e-4, rz + 0.012] });
        lid.add(rbox(0.15, 2e-3, 0.1, 1e-3), "glass.tinted", { p: [0, -22e-4, rz + 0.01] });
        lid.add(rbox(0.11, 24e-4, 0.03, 1e-3), "plastic.dark", { p: [0, -22e-4, 0.035] });
        for (let k = 0; k < 6; k++) lid.add(rbox(0.1, 12e-4, 18e-4, 5e-4), "plastic.grey", { p: [0, -36e-4, 0.024 + k * 44e-4] });
        for (const sx of [-1, 1]) lid.add(rod([sx * 0.04, 6e-3, 2e-3], [sx * 0.075, 6e-3, 2e-3], 62e-4, 62e-4, 12), "plastic.dark");
        b.add(rbox(0.032, 0.014, 0.012, 3e-3), "plastic.dark", { p: [0, H - 3e-3, -rz - 2e-3] });
        knob(b.at({ p: [0.08, 0.085, rz] }), { r: 0.014, look: "plastic.dark", pointer: "paint.white", name: "knob0" });
        b.add(rbox(0.03, 0.062, 4e-3, 15e-4), "plastic.dark", { p: [0, H - 0.031, rz + 8e-4] });
        lamp(b.at({ p: [0.08, 0.125, rz] }), { r: 6e-3, look: "glow.hot", rim: "plastic.grey", name: "lamp0" });
        const bw2 = 0.2;
        const bd2 = 0.17;
        const bh2 = 0.075;
        const bk = b.part("basket0", { p: [0, H - 8e-3, -bd2 / 2] });
        fryBasket(bk, bw2, bh2, bd2);
        const hy = -0.032;
        bk.add(sweep([[0, 0, bd2], [0, -0.012, bd2 + 0.012], [0, hy, bd2 + 0.022], [0, hy, rz + bd2 / 2 + 0.014]], 35e-4, { seg: 20, radial: 8, caps: true }), "metal.steel");
        const h0 = [0, hy, rz + bd2 / 2 + 0.01];
        const h1 = [0, hy - 0.05, rz + bd2 / 2 + 0.058];
        bk.add(rod(h0, h1, 0.0105, 0.0115, 14), "plastic.dark");
        bk.add(sphere(0.0115, 12, 8), "plastic.dark", { p: h1 });
        const hm = [0, (h0[1] + h1[1]) / 2, (h0[2] + h1[2]) / 2];
        const hd = [0, h1[1] - h0[1], h1[2] - h0[2]];
        bk.mark("grip0", hm, gripRot(hd, [0, 1, 0]));
        bk.mark("grip", hm, gripRot(hd, [0, 1, 0]));
        bk.mark("inside0", [0, -bh2 + 4e-3, bd2 / 2]);
        bk.p.g.userData.poses = { lo: [0, H - 8e-3, -bd2 / 2, 0], hi: [0, H + 0.06, -bd2 / 2, 0] };
        return;
      }
      const W = 0.45;
      const D = 0.4;
      const yo = 0.27;
      const top = 0.33;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.012, 0.035, 12), "metal.steel", { p: [sx * (W / 2 - 0.03), 0, sz * (D / 2 - 0.03)] });
      b.add(rboxN(W, yo - 0.03, D, 6e-3, 2, 2, 2), body, { p: [0, (yo + 0.03) / 2, 0] });
      b.add(rbox(W - 0.04, 0.05, 4e-3, 2e-3), "metal.dark", { p: [0, 0.09, D / 2 + 1e-3] });
      const wx = 0.17;
      const wz = 0.26;
      const xs = [-0.105, 0.105];
      const fh = top - yo;
      const fy = (yo + top) / 2;
      b.add(rbox(W, fh, (D - wz) / 2, 3e-3), body, { p: [0, fy, wz / 2 + (D - wz) / 4] });
      b.add(rbox(W, fh, (D - wz) / 2, 3e-3), body, { p: [0, fy, -wz / 2 - (D - wz) / 4] });
      const sideW = W / 2 - 0.105 - wx / 2;
      for (const s of [-1, 1]) b.add(rbox(sideW, fh, wz + 4e-3, 3e-3), body, { p: [s * (W / 2 - sideW / 2), fy, 0] });
      b.add(rbox(0.04, fh, wz + 4e-3, 3e-3), body, { p: [0, fy, 0] });
      xs.forEach((x, i) => {
        oil(`oil${i}`, wx + 2e-3, wz + 2e-3, yo + 6e-4, x);
        bubbleSet(x, wx, wz, yo + 6e-4);
      });
      b.mark("surface", [xs[0], yo + 6e-4, 0]);
      for (const x of xs) {
        b.add(rod([x, top - 2e-3, D / 2 - 0.01], [x, top + 0.04, D / 2 - 0.01], 3e-3, 3e-3, 8), "metal.steel");
        b.add(torus(68e-4, 22e-4, 6, 14, PI), "metal.steel", { p: [x, top + 0.0468, D / 2 - 0.01], r: [0, PI / 2, PI] });
      }
      const ry0 = top;
      const ry1 = top + 0.13;
      b.add(rbox(W, ry1 - ry0, 0.05, 4e-3), body, { p: [0, (ry0 + ry1) / 2, -D / 2 + 0.025] });
      xs.forEach((x, i) => {
        knob(b.at({ p: [x, ry0 + 0.085, -D / 2 + 0.05] }), { r: 0.016, look: "plastic.dark", pointer: "paint.white", name: `knob${i}`, skirt: "metal.steel" });
        lamp(b.at({ p: [x + 0.05, ry0 + 0.085, -D / 2 + 0.05] }), { r: 6e-3, look: "glow.hot", rim: "metal.steel", name: `lamp${i}` });
      });
      const railY = ry1 - 0.025;
      const railZ = -D / 2 + 0.065;
      b.add(rod([-W / 2 + 0.02, railY, railZ], [W / 2 - 0.02, railY, railZ], 45e-4, 45e-4, 10), "metal.steel");
      for (const s of [-1, 1]) b.add(rod([s * (W / 2 - 0.03), railY, -D / 2 + 0.048], [s * (W / 2 - 0.03), railY, railZ], 4e-3, 4e-3, 8), "metal.steel");
      const bw = 0.15;
      const bh = 0.105;
      const bd = 0.22;
      xs.forEach((x, i) => {
        const hookY = 0.036;
        const lo = [x, top + 4e-3, -wz / 2 + 0.012, 0];
        const hi = [x, railY + 45e-4 + 24e-4 - hookY, railZ + 6e-3, 0];
        const bk = b.part(`basket${i}`, { p: [lo[0], lo[1], lo[2]] });
        fryBasket(bk, bw, bh, bd);
        for (const s of [-1, 1])
          bk.add(
            sweep(
              [
                [s * 0.045, -0.012, 2e-3],
                [s * 0.045, 0.02, 2e-3],
                [s * 0.045, hookY - 2e-3, 0],
                [s * 0.045, hookY, -6e-3],
                [s * 0.045, hookY - 4e-3, -0.0115],
                [s * 0.045, hookY - 0.012, -0.0125]
              ],
              24e-4,
              { seg: 24, radial: 6, caps: "round" }
            ),
            "metal.steel"
          );
        bk.add(sweep([[0, 0, bd], [0, 0.025, bd + 0.05], [0, 0.06, bd + 0.12]], 42e-4, { seg: 14, radial: 8, caps: true }), "metal.steel");
        bk.add(rod([0, 0.056, bd + 0.112], [0, 0.09, bd + 0.215], 0.0115, 0.0125, 14), "rubber.black");
        bk.add(sphere(0.0125, 12, 8), "rubber.black", { p: [0, 0.09, bd + 0.215] });
        const gm = [0, 0.073, bd + 0.163];
        const gr = gripRot([0, 0.034, 0.103], [0, 1, 0]);
        bk.mark(`grip${i}`, gm, gr);
        if (i === 0) bk.mark("grip", gm, gr);
        bk.mark(`inside${i}`, [0, -bh + 4e-3, bd / 2]);
        bk.p.g.userData.poses = { lo, hi };
      });
    }
  }
};
export {
  lib45
};
