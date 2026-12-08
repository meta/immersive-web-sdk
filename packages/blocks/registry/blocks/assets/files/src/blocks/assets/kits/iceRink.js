/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, MeshStandardMaterial, RingGeometry, Shape, ShapeGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { merge, noise3, paint, rod } from "../core.js";
import { surface } from "../geo.js";
import { colorMat } from "../look.js";
function rinkShape(w, l, r) {
  const s = new Shape();
  const x = w / 2;
  const y = l / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
function ringBand(W, L, R, a, b, y0, y1) {
  const outer = rinkShape(W + 2 * b, L + 2 * b, R + b);
  outer.holes.push(rinkShape(W + 2 * a, L + 2 * a, R + a));
  const g = new ExtrudeGeometry(outer, { depth: y1 - y0, bevelEnabled: false, curveSegments: 14 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}
function perimeter(W, L, R, step) {
  const out = [];
  const hx = W / 2 - R;
  const hz = L / 2 - R;
  const arc = (cx, cz, a0) => (t) => {
    const a = a0 + t * Math.PI / 2;
    return [cx + Math.cos(a) * R, cz + Math.sin(a) * R, Math.cos(a), Math.sin(a)];
  };
  const q = Math.PI / 2 * R;
  const segs = [
    [(t) => [W / 2, -hz + t * 2 * hz, 1, 0], 2 * hz],
    [arc(hx, hz, 0), q],
    [(t) => [hx - t * 2 * hx, L / 2, 0, 1], 2 * hx],
    [arc(-hx, hz, Math.PI / 2), q],
    [(t) => [-W / 2, hz - t * 2 * hz, -1, 0], 2 * hz],
    [arc(-hx, -hz, Math.PI), q],
    [(t) => [-hx + t * 2 * hx, -L / 2, 0, -1], 2 * hx],
    [arc(hx, -hz, Math.PI * 1.5), q]
  ];
  for (const [f, len] of segs) {
    const n = Math.max(1, Math.round(len / step));
    for (let j = 0; j < n; j++) {
      const [x, z, nx, nz] = f(j / n);
      out.push({ x, z, nx, nz });
    }
  }
  return out;
}
function flat(g, x, y, z) {
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
function cbox(w, h, d, color) {
  return paint(new BoxGeometry(w, h, d), () => color);
}
function rotY(x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [x * c + z * s, -x * s + z * c];
}
function iceSheet(W, L, R, y, seed, perM = 1.6) {
  const hx = W / 2 - R;
  const hz = L / 2 - R;
  const g = surface(Math.round(W * perM), Math.round(L * perM), (u, v) => {
    let x = (u - 0.5) * W;
    let z = (v - 0.5) * L;
    const dx = Math.abs(x) - hx;
    const dz = Math.abs(z) - hz;
    if (dx > 0 && dz > 0) {
      const d = Math.hypot(dx, dz);
      if (d > R) {
        x = Math.sign(x) * (hx + dx / d * R);
        z = Math.sign(z) * (hz + dz / d * R);
      }
    }
    return [x, y, z];
  }, { flip: true });
  return paint(g, (x, _y, z) => {
    const dx = Math.max(0, Math.abs(x) - hx);
    const dz = Math.max(0, Math.abs(z) - hz);
    const edge = dx > 0 && dz > 0 ? R - Math.hypot(dx, dz) : Math.min(W / 2 - Math.abs(x), L / 2 - Math.abs(z));
    const snow = Math.max(0, 1 - edge / 1.6);
    const n = noise3(x * 0.35, 0, z * 0.35, seed) * 0.6 + noise3(x * 1.7, 2, z * 0.25, seed + 3) * 0.4;
    const r = 0.64 + 0.1 * n + 0.24 * snow;
    const gg = 0.78 + 0.07 * n + 0.16 * snow;
    const b = 0.94 + 0.03 * n + 0.05 * snow;
    return new Color(Math.min(1, r), Math.min(1, gg), Math.min(1, b));
  });
}
const TEAM_BLUE = 1920936;
const TEAM_RED = 13115436;
const SEAT_COLORS = [1920936, 2777796, 1920936, 13115436, 1920936, 2777796];
const SKIN = [15845285, 14262394, 11038540, 7226928, 15251604, 13012580];
const HAIR = [2759956, 4861984, 9071162, 1381653, 13214298, 7039851];
const SHIRT = [TEAM_BLUE, TEAM_BLUE, TEAM_RED, TEAM_RED, 16053492, 2777796, 2303534, 15909424, 4029002];
const PANTS = [2830656, 3817290, 1976900, 4866102, 2236962];
function seatedFigure(rnd, kit) {
  const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
  const skin = pick(SKIN);
  const hair = kit !== void 0 ? 1119256 : pick(HAIR);
  const shirt = kit ?? pick(SHIRT);
  const pants = kit !== void 0 ? 1119256 : pick(PANTS);
  const sc = 0.92 + rnd() * 0.14;
  const lean = (rnd() - 0.5) * 0.06;
  const parts = [
    cbox(0.34, 0.14, 0.44, pants).translate(0, 0.07, 0.14),
    // thighs on the seat
    cbox(0.3, 0.44, 0.12, pants).translate(0, -0.2, 0.36),
    // shins
    cbox(0.4, 0.52, 0.24, shirt).translate(lean, 0.39, -0.04),
    // torso
    cbox(0.42, 0.06, 0.25, shirt).translate(lean, 0.62, -0.04),
    // shoulders
    cbox(0.18, 0.22, 0.2, skin).translate(lean, 0.78, -0.03),
    // head
    cbox(0.2, 0.07, 0.22, hair).translate(lean, 0.91, -0.05)
    // hair / helmet
  ];
  if (kit === void 0 && rnd() < 0.2) {
    parts.push(cbox(0.09, 0.5, 0.1, shirt).translate(lean - 0.25, 0.86, -0.02), cbox(0.09, 0.5, 0.1, shirt).translate(lean + 0.25, 0.86, -0.02));
  } else {
    parts.push(cbox(0.09, 0.42, 0.1, shirt).translate(lean - 0.245, 0.38, 0.02), cbox(0.09, 0.42, 0.1, shirt).translate(lean + 0.245, 0.38, 0.02));
  }
  const g = merge(parts, true);
  g.scale(sc, sc, sc);
  return g;
}
let shadowMat;
function blobMat() {
  shadowMat ?? (shadowMat = new MeshStandardMaterial({ color: 659480, roughness: 1, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false }));
  return shadowMat;
}
let glintMat;
function glintMaterial() {
  glintMat ?? (glintMat = new MeshStandardMaterial({ color: 16777215, emissive: 15003391, emissiveIntensity: 0.55, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false }));
  return glintMat;
}
function blobShadow(k, x, z, r, y, sx = 1, sz = 1) {
  for (const f of [1, 0.72, 0.46]) {
    const c = new CircleGeometry(r * f, 14);
    c.scale(sx, sz, 1);
    k.bgGeo(flat(c, x, y, z), blobMat());
  }
}
function puck(k, x, y, z) {
  k.geo(new CylinderGeometry(0.038, 0.038, 0.025, 16), "rubber.black", { p: [x, y + 0.0125, z] });
  blobShadow(k, x, z, 0.06, y + 4e-3);
}
function cone(k, x, y, z, s = 1) {
  const orange = colorMat(16738842, "plastic");
  k.geo(new BoxGeometry(0.26 * s, 0.025 * s, 0.26 * s), orange, { p: [x, y + 0.012 * s, z] });
  k.geo(new CylinderGeometry(0.018 * s, 0.1 * s, 0.24 * s, 12, 1, true), orange, { p: [x, y + 0.145 * s, z] });
  k.geo(new CylinderGeometry(0.06 * s, 0.075 * s, 0.05 * s, 12, 1, true), "paint.white", { p: [x, y + 0.13 * s, z] });
  blobShadow(k, x, z, 0.24 * s, y + 4e-3);
}
function stick(k, x, z, dx, dz, color) {
  const top = [x + dx * 0.32, 1.32, z + dz * 0.32];
  const heel = [x, 0.05, z];
  k.geo(rod(heel, top, 0.016, 0.016, 5), colorMat(color, "satin"));
  k.geo(rod([top[0] - dx * 0.035, top[1] - 0.15, top[2] - dz * 0.035], top, 0.019, 0.019, 5), "rubber.black");
  const ry = Math.atan2(dx, dz) + Math.PI / 2;
  const [ox, oz] = rotY(0.15, 0, ry);
  k.geo(new BoxGeometry(0.32, 0.075, 0.012), "paint.white", { p: [x + ox, 0.04, z + oz], r: [0, ry, 0] });
}
function lowGoal(k, z, y, ry) {
  const at = (lx, ly, lz) => {
    const [ox, oz] = rotY(lx, lz, ry);
    return [ox, y + ly, z + oz];
  };
  const red = colorMat(TEAM_RED, "gloss");
  k.geo(rod(at(-0.915, 0, 0), at(-0.915, 1.22, 0), 0.03, 0.03, 8), red);
  k.geo(rod(at(0.915, 0, 0), at(0.915, 1.22, 0), 0.03, 0.03, 8), red);
  k.geo(rod(at(-0.915, 1.22, 0), at(0.915, 1.22, 0), 0.03, 0.03, 8), red);
  k.geo(rod(at(-0.915, 0.02, 0), at(-0.6, 0.02, -1), 0.02, 0.02, 6), "paint.white");
  k.geo(rod(at(0.915, 0.02, 0), at(0.6, 0.02, -1), 0.02, 0.02, 6), "paint.white");
  k.geo(rod(at(-0.6, 0.02, -1), at(0.6, 0.02, -1), 0.02, 0.02, 6), "paint.white");
  const net = colorMat(15922422, "tinted", true);
  k.geo(new BoxGeometry(1.2, 0.9, 0.01), net, { p: at(0, 0.45, -1), r: [-0.35, ry, 0] });
  k.geo(new BoxGeometry(1.8, 0.01, 0.6), net, { p: at(0, 1.1, -0.3), r: [0, ry, 0] });
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.01, 1, 0.95), net, { p: at(s * 0.78, 0.55, -0.48), r: [0, ry + s * 0.28, 0] });
  blobShadow(k, at(0, 0, -0.5)[0], at(0, 0, -0.5)[2], 1, y + 4e-3, 1, 0.6);
}
function stand(k, cx, cz, ry, len, rows, seed) {
  const rise = 0.42;
  const run = 0.82;
  const crowd = [];
  const at = (lx, ly, lz) => {
    const [x, z] = rotY(lx, lz, ry);
    return [cx + x, ly, cz + z];
  };
  k.geo(new BoxGeometry(len, 1.1, 0.2), "stone.light", { p: at(0, 0.55, 0.1), r: [0, ry, 0] });
  k.geo(cbox(len, 0.18, 0.02, TEAM_BLUE), "vc.satin", { p: at(0, 0.85, 0.21), r: [0, ry, 0] });
  const seatW = 0.52;
  const nSeats = Math.floor(len / seatW);
  const aisleEvery = 14;
  for (let r = 0; r < rows; r++) {
    const y = 0.5 + r * rise;
    const z0 = -r * run;
    k.bgGeo(new BoxGeometry(len, y, run), "stone.light", { p: at(0, y / 2, z0 - run / 2), r: [0, ry, 0] });
    const colOf = (i) => SEAT_COLORS[(Math.floor((i + aisleEvery / 2) / aisleEvery) + seed + (r > rows - 3 ? 3 : 0)) % SEAT_COLORS.length];
    for (let i = 0; i < nSeats; i++) {
      if (i % aisleEvery === aisleEvery / 2) continue;
      const lx = -len / 2 + seatW / 2 + i * seatW;
      k.geo(cbox(0.44, 0.4, 0.06, colOf(i)), "vc.satin", { p: at(lx, y + 0.6, z0 - run * 0.78), r: [0, ry, 0] });
      crowd.push({ p: at(lx, y + 0.45, z0 - run * 0.5), ry: ry + (k.rnd() - 0.5) * 0.3, row: r });
    }
    for (let i0 = 0; i0 < nSeats; i0 += aisleEvery) {
      const a = i0 === 0 ? 0 : i0 - aisleEvery / 2 + 1;
      const b = Math.min(nSeats, i0 + aisleEvery / 2);
      if (b <= a) continue;
      const x0 = -len / 2 + a * seatW;
      const x1 = -len / 2 + b * seatW;
      k.geo(cbox(x1 - x0 - 0.06, 0.07, 0.4, colOf(i0)), "vc.satin", { p: at((x0 + x1) / 2, y + 0.42, z0 - run * 0.52), r: [0, ry, 0] });
    }
  }
  for (let i = aisleEvery / 2; i < nSeats; i += aisleEvery) {
    const lx = -len / 2 + seatW / 2 + i * seatW;
    for (let r = 0; r < rows; r++) k.geo(new BoxGeometry(0.5, 0.03, 0.06), "paint.accent", { p: at(lx, 0.5 + r * rise + 0.015, -r * run - 0.03), r: [0, ry, 0] });
  }
  const top = 0.5 + (rows - 1) * rise;
  const back = -rows * run;
  k.geo(rod(at(-len / 2, top + 1.05, back + 0.1), at(len / 2, top + 1.05, back + 0.1), 0.03, 0.03, 6), "metal.brushed");
  for (let x = -len / 2; x <= len / 2 + 0.01; x += 2) k.geo(rod(at(x, top, back + 0.1), at(x, top + 1.05, back + 0.1), 0.025, 0.025, 6), "metal.brushed");
  return crowd;
}
const iceRink = {
  iceRink: {
    desc: 'Indoor ice arena: glossy rink with hockey markings (red / blue lines, face-off circles, blue creases), white dasher boards with ads, safety glass, hockey goals at both ends, team benches, tiered stands with a busy crowd, centre-hung video cube, banners, big far-wall scoreboard, steel roof trusses with flood lamps; params.mode "curling" swaps the markings for curling sheets with stones and brooms',
    tags: ["ice", "rink", "hockey", "curling", "skating", "arena", "stadium", "winter", "sport", "shootout", "puck", "indoor"],
    theme: "snow",
    size: [26, 46],
    params: {
      mode: '"hockey" (default: goals, crease, pucks) or "curling" (three curling sheets on the ice, stones and brooms; MR = tabletop curling table; hockey MR = 3 x 4 m floor mini rink)'
    },
    spots: {
      player: "hockey: shooter just inside the neutral zone (2 m behind the near blue line), facing the far goal ~16 m away; curling: standing at the hack of the centre sheet",
      work: "hockey: far goal mouth centre (aim point); curling: button of the far house",
      customer: "hockey: goalie stance in the crease (facing the player); curling: skip behind the house",
      queue: "teammates waiting along the side boards",
      ui: "eye-height panel space ahead-left of the player",
      goal: "far goal line centre (on the ice)",
      puck: "hockey: puck start on the ice in front of the player; curling: stone start at the hack",
      shots: "shooting positions on an arc around the far goal (on the ice; curling: delivery points by the hack)",
      crease: "centre of the far goal crease (on the ice)",
      bench: "free team-bench seat points behind the side boards between the blue lines (MR: bench beside the mini rink)",
      scoreboard: "big scoreboard display centred on the far wall (MR: flip score card on the bench)",
      hack: "curling hack (hockey: same as player)",
      house: "curling house button (hockey: far crease centre)",
      stones: "curling stones waiting by the hack (hockey: spare pucks on the ice)",
      centerIce: "centre ice face-off dot"
    },
    build(k) {
      const curling = String(k.param("mode", "hockey")) === "curling";
      const W = k.w;
      const L = k.d;
      const R = Math.min(7, W / 3);
      const ICE = 0.015;
      const goalZ = -L / 2 + 3.4;
      if (k.mr) {
        if (curling) {
          const sheet = k.asset("curlingSheet", { p: [0, 0, 0] }, { variant: "tabletop" });
          sheet?.updateMatrixWorld(true);
          const house = sheet ? anchorPosition(sheet, "house") : null;
          const hack = sheet ? anchorPosition(sheet, "hack") : null;
          const hv = house ? [house.x, house.y, house.z] : [0, 0.8, -1];
          const kv = hack ? [hack.x, hack.y, hack.z] : [0, 0.8, 1];
          k.spot("work", hv);
          k.spot("house", hv);
          k.spot("goal", hv);
          k.spot("crease", hv);
          k.spot("hack", kv);
          k.spot("puck", kv);
          k.spot("player", [0, 0, kv[2] + 0.7], Math.PI);
          const st = [];
          for (let i = 0; i < 4; i++) st.push([0.42, kv[1], kv[2] - 0.1 - i * 0.08]);
          k.instances("curlingStone", st.slice(0, 2).map((p) => ({ p })), { variant: "tabletopRed" });
          k.instances("curlingStone", st.slice(2).map((p) => ({ p })), { variant: "tabletopYellow" });
          k.spotList("stones", st);
          k.spotList("shots", [kv]);
          k.spot("customer", [0.6, 0, hv[2] - 0.6], 0);
          k.spotList("queue", [[1.3, 0, kv[2] + 0.5], [1.8, 0, kv[2] + 0.8]]);
          k.spot("ui", [-0.9, 1.4, 0.4]);
          const bn = k.asset("bench", { p: [1.3, 0, -0.2], ry: -Math.PI / 2 }, { variant: "plain" });
          bn?.updateMatrixWorld(true);
          const seat = bn ? anchorPosition(bn, "seat") : null;
          const sv = seat ? [seat.x, seat.y, seat.z] : [1.3, 0.45, -0.2];
          k.spotList("bench", [sv]);
          const fb = k.asset("scoreboard", { p: [sv[0], sv[1], sv[2] - 0.42], ry: -Math.PI / 2 }, { variant: "flip" });
          fb?.updateMatrixWorld(true);
          const fd = fb ? anchorPosition(fb, "display") : null;
          k.spot("scoreboard", fd ? [fd.x, fd.y, fd.z] : [sv[0], sv[1] + 0.25, sv[2] - 0.42]);
          k.spot("centerIce", [0, kv[1], 0]);
        } else {
          const MW = 3;
          const ML = 4;
          const MRr = 0.8;
          const top = 0.02;
          k.geo(iceSheet(MW, ML, MRr, top, k.seed, 8), "vc.gloss");
          k.geo(ringBand(MW, ML, MRr, 0, 0.06, 0, 0.06), "paint.accent");
          k.geo(ringBand(MW, ML, MRr, 0, 0.06, 0.06, 0.3), "paint.white");
          k.geo(ringBand(MW, ML, MRr, -0.01, 0.08, 0.3, 0.33), colorMat(TEAM_BLUE, "plastic"));
          const mm = top + 4e-3;
          const red2 = colorMat(TEAM_RED, "satin");
          const blue2 = colorMat(TEAM_BLUE, "satin");
          const lineZ = -ML / 2 + 0.55;
          k.geo(new BoxGeometry(MW, 2e-3, 0.06), red2, { p: [0, mm, 1.1] });
          k.geo(new BoxGeometry(MW, 2e-3, 0.08), blue2, { p: [0, mm, 0.15] });
          k.geo(new BoxGeometry(MW - 0.5, 2e-3, 0.02), red2, { p: [0, mm, lineZ] });
          k.geo(flat(new CircleGeometry(0.5, 24, 0, Math.PI), 0, top + 3e-3, lineZ), colorMat(8829414, "satin"));
          k.geo(flat(new RingGeometry(0.48, 0.5, 24, 1, 0, Math.PI), 0, mm + 1e-3, lineZ), red2);
          for (const sx of [-1, 1]) {
            k.geo(flat(new RingGeometry(0.5, 0.52, 32), sx * 0.75, mm, lineZ + 0.95), red2);
            k.geo(flat(new CircleGeometry(0.06, 12), sx * 0.75, mm + 1e-3, lineZ + 0.95), red2);
          }
          k.geo(flat(new RingGeometry(0.42, 0.44, 32), 0, mm + 1e-3, 1.1), blue2);
          k.geo(flat(new CircleGeometry(0.05, 12), 0, mm + 2e-3, 1.1), blue2);
          const g = k.asset("goal", { p: [0, top, lineZ] }, { variant: "hockey", scale: 0.6 });
          g?.updateMatrixWorld(true);
          const line = g ? anchorPosition(g, "line") : null;
          if (g && line) {
            g.position.x -= line.x;
            g.position.z += lineZ - line.z;
            g.updateMatrixWorld(true);
          }
          blobShadow(k, 0, lineZ - 0.3, 0.6, top + 5e-3, 1, 0.6);
          const mouth = g ? anchorPosition(g, "mouth") : null;
          k.spot("work", mouth ? [mouth.x, mouth.y, mouth.z] : [0, 0.38, lineZ + 0.1]);
          k.spot("goal", [0, top, lineZ]);
          k.spot("crease", [0, top, lineZ + 0.3]);
          k.spot("house", [0, top, lineZ + 0.3]);
          k.spot("customer", [0, top, lineZ + 0.25], 0);
          k.spot("puck", [0, top, 1.1]);
          k.asset("hockeyPuck", { p: [0, top, 1.1] }, { variant: "ice" });
          blobShadow(k, 0, 1.1, 0.06, top + 5e-3);
          const spare = [[-0.5, top, 1.45], [-0.3, top, 1.5], [-0.1, top, 1.42]];
          for (const p of spare) puck(k, p[0], top, p[2]);
          k.spotList("stones", spare);
          cone(k, 0.45, top, 0.55, 0.8);
          cone(k, -0.5, top, 0.05, 0.8);
          k.asset("hockeyStick", { p: [0.7, top, 1.4], rx: Math.PI / 2 - 0.02, ry: -0.4 }, { variant: "ice" });
          k.spot("player", [0, 0, 2.55], Math.PI);
          k.spot("hack", [0, 0, 2.55]);
          k.spotList("shots", [[-0.6, top, 0.6], [0, top, 0.9], [0.6, top, 0.6]]);
          k.spotList("queue", [[2.1, 0, 1.6], [2.5, 0, 2.1]]);
          const bn = k.asset("bench", { p: [MW / 2 + 0.5, 0, 0.1], ry: -Math.PI / 2 }, { variant: "plain" });
          bn?.updateMatrixWorld(true);
          const seat = bn ? anchorPosition(bn, "seat") : null;
          const sv = seat ? [seat.x, seat.y, seat.z] : [MW / 2 + 0.5, 0.45, 0.1];
          k.spotList("bench", [sv, [sv[0], sv[1], sv[2] + 0.4]]);
          const fb = k.asset("scoreboard", { p: [sv[0], sv[1], sv[2] - 0.38], ry: -Math.PI / 2 }, { variant: "flip" });
          fb?.updateMatrixWorld(true);
          const fd = fb ? anchorPosition(fb, "display") : null;
          k.spot("scoreboard", fd ? [fd.x, fd.y, fd.z] : [sv[0], sv[1] + 0.25, sv[2] - 0.38]);
          k.spot("ui", [-MW / 2 - 0.4, 1.4, 0.5]);
          k.spot("centerIce", [0, top, 1.1]);
        }
        k.hemi(15266047, 9082536, 1);
        k.sun(16777215, 1.7, [0.4, 1, 0.5], { span: 4 });
        return;
      }
      const G = 3.2;
      const rows = 9;
      const standDepth = rows * 0.82;
      const AW = W + 2 * (G + standDepth + 1.4);
      const AD = L + 2 * (G + standDepth + 1.4);
      const H = 14;
      k.shell({ h: H, wall: 1779520, floor: "rubber.black", ceiling: 1185570, skirting: "paint.dark", w: AW, d: AD });
      k.geo(iceSheet(W, L, R, ICE, k.seed), "vc.gloss");
      const red = colorMat(TEAM_RED, "satin");
      const blue = colorMat(TEAM_BLUE, "satin");
      const halfAt = (z) => {
        const dz = Math.abs(z) - (L / 2 - R);
        return dz <= 0 ? W / 2 : W / 2 - R + Math.sqrt(Math.max(0, R * R - dz * dz));
      };
      const scuffY = ICE + 2e-3;
      const creaseY = ICE + 4e-3;
      const my = ICE + 6e-3;
      const fx = Math.min(6.7, W / 2 - 5.2);
      const ezZ = goalZ + 6.1;
      const blueZ = L / 2 - 22.9 * L / 61;
      if (!curling) {
        k.geo(new BoxGeometry(W, 2e-3, 0.3), red, { p: [0, my, 0] });
        for (const s of [-1, 1]) {
          k.geo(new BoxGeometry(W, 2e-3, 0.3), blue, { p: [0, my, s * blueZ] });
          const gz = s * -goalZ;
          k.geo(new BoxGeometry(halfAt(gz) * 2 - 0.1, 2e-3, 0.05), red, { p: [0, my, gz] });
          const t0 = s < 0 ? Math.PI : 0;
          k.geo(flat(new CircleGeometry(1.83, 28, t0, Math.PI), 0, creaseY, gz), colorMat(8829414, "satin"));
          k.geo(flat(new RingGeometry(1.77, 1.83, 28, 1, t0, Math.PI), 0, my + 1e-3, gz), red);
          for (const sx of [-1, 1]) {
            const cz = s * -ezZ;
            k.geo(flat(new RingGeometry(4.5, 4.57, 56), sx * fx, my, cz), red);
            k.geo(flat(new CircleGeometry(0.3, 16), sx * fx, my + 1e-3, cz), red);
            for (const hz of [-1, 1]) for (const hx of [-1, 1]) k.geo(new BoxGeometry(0.07, 2e-3, 0.6), red, { p: [sx * fx + hx * 0.9, my, cz + hz * 4.84] });
            for (const hx of [-1, 1]) for (const hz of [-1, 1]) {
              k.geo(new BoxGeometry(0.6, 2e-3, 0.06), red, { p: [sx * fx + hx * 0.75, my, cz + hz * 0.45] });
              k.geo(new BoxGeometry(0.06, 2e-3, 0.45), red, { p: [sx * fx + hx * 0.45, my, cz + hz * 0.65] });
            }
            k.geo(flat(new CircleGeometry(0.3, 16), sx * fx, my + 1e-3, s * (blueZ - 1.5)), red);
          }
        }
        k.geo(flat(new RingGeometry(4.5, 4.57, 56), 0, my, 0), blue);
        k.geo(flat(new CircleGeometry(0.15, 12), 0, my + 1e-3, 0), blue);
      }
      const scuffMat = colorMat(15660025, "matte");
      const scuff = (x, z, r, sx = 1, sz = 1) => {
        const sh = new Shape();
        const n = 14;
        const ph = k.rnd() * 10;
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2;
          const rr = r * (0.7 + 0.3 * Math.abs(Math.sin(a * 2.3 + ph)) + k.range(-0.08, 0.08));
          const px = Math.cos(a) * rr * sx;
          const py = Math.sin(a) * rr * sz;
          if (i === 0) sh.moveTo(px, py);
          else sh.lineTo(px, py);
        }
        k.geo(flat(new ShapeGeometry(sh), x, scuffY, z), scuffMat);
      };
      if (!curling) {
        for (const s of [-1, 1]) {
          scuff(0, s * -(goalZ + 2.4), 1.6, 1.4, 0.7);
          for (const sx of [-1, 1]) scuff(sx * fx, s * -ezZ, 1);
        }
        scuff(0, 0, 1.1);
      }
      for (let i = 0; i < k.n(10, 4); i++) {
        const s = k.chance(0.5) ? 1 : -1;
        scuff(s * (W / 2 - 0.9), k.range(-L / 2 + R, L / 2 - R), k.range(0.6, 1.1), 0.6, 2.2);
      }
      for (let i = 0; i < k.n(70, 20); i++) {
        const x = k.range(-W / 2 + 2, W / 2 - 2);
        const z = k.range(-L / 2 + 2, L / 2 - 2);
        const r = k.range(1.5, 7);
        k.geo(flat(new RingGeometry(r, r + 0.018, 10, 1, k.range(0, Math.PI * 2), k.range(0.25, 0.8)), x, scuffY + 1e-3, z), colorMat(12569302, "satin"));
      }
      k.geo(ringBand(W, L, R, 0, 0.12, 0, 0.22), "paint.accent");
      k.geo(ringBand(W, L, R, 0, 0.12, 0.22, 1), "paint.white");
      k.geo(ringBand(W, L, R, -0.02, 0.18, 1, 1.07), colorMat(TEAM_BLUE, "plastic"));
      const benchLen = Math.min(5.2, blueZ - 0.4);
      const inBenchGap = (p) => p.nx > 0.99 && Math.abs(p.z) < benchLen + 0.5;
      const edge = perimeter(W, L, R, 1.85);
      edge.forEach((a, i) => {
        const b = edge[(i + 1) % edge.length];
        if (inBenchGap(a) && inBenchGap(b)) return;
        const ax = a.x + a.nx * 0.078;
        const az = a.z + a.nz * 0.078;
        const bx2 = b.x + b.nx * 0.078;
        const bz2 = b.z + b.nz * 0.078;
        const len = Math.hypot(bx2 - ax, bz2 - az);
        k.geo(new BoxGeometry(len, 1.68, 0.015), "glass.clear", { p: [(ax + bx2) / 2, 1.91, (az + bz2) / 2], r: [0, Math.atan2(-(bz2 - az), bx2 - ax), 0] });
      });
      for (const p of edge) {
        if (inBenchGap(p)) continue;
        const ry = Math.atan2(p.nx, p.nz);
        k.geo(new BoxGeometry(0.06, 1.68, 0.05), "metal.brushed", { p: [p.x + p.nx * 0.08, 1.91, p.z + p.nz * 0.08], r: [0, ry, 0] });
      }
      const adCols = [15909424, 2792847, 15167313, 2508371, 9089405, 14034984, 3835647, 16748459];
      let ai = 0;
      const ad = (x, z, ry, w) => {
        const c = adCols[ai++ % adCols.length];
        k.geo(cbox(w, 0.52, 0.012, c), "vc.satin", { p: [x, 0.6, z], r: [0, ry, 0] });
        k.geo(cbox(w * 0.62, 0.12, 0.014, 16777215), "vc.satin", { p: [x, 0.6, z], r: [0, ry, 0] });
      };
      for (const s of [-1, 1]) {
        for (let z = -L / 2 + R + 1.4; z < L / 2 - R - 1.2; z += 2.9) ad(s * (W / 2 - 7e-3), z, Math.PI / 2, 2.5);
        for (let x = -W / 2 + R + 1.3; x < W / 2 - R - 1.2; x += 2.9) ad(x, s * (L / 2 - 7e-3), 0, 2.5);
      }
      let workP = [0, 0.62, goalZ + 0.3];
      if (!curling) {
        const far = k.asset("goal", { p: [0, ICE, goalZ] }, { variant: "hockey" });
        far?.updateMatrixWorld(true);
        const line = far ? anchorPosition(far, "line") : null;
        if (far && line) {
          far.position.x -= line.x;
          far.position.z += goalZ - line.z;
          far.updateMatrixWorld(true);
        }
        const m = far ? anchorPosition(far, "mouth") : null;
        if (m) workP = [m.x, m.y, m.z];
        blobShadow(k, 0, goalZ - 0.45, 1.05, creaseY + 1e-3, 1, 0.55);
        lowGoal(k, -goalZ, ICE, Math.PI);
        for (const s of [-1, 1]) {
          k.geo(new BoxGeometry(0.34, 0.3, 0.3), "paint.dark", { p: [0, 2.9, s * (L / 2 + 0.08)] });
          k.geo(new CylinderGeometry(0.11, 0.11, 0.24, 12), colorMat(16724774, "glow"), { p: [0, 3.17, s * (L / 2 + 0.08)] });
        }
      }
      let playerZ = -blueZ + 2.1;
      if (!curling) {
        k.spot("work", workP);
        k.spot("goal", [0, ICE, goalZ]);
        k.spot("crease", [0, ICE, goalZ + 0.9]);
        k.spot("house", [0, ICE, goalZ + 0.9]);
        k.spot("customer", [0, ICE, goalZ + 0.55], 0);
        k.spot("player", [0, ICE, playerZ], Math.PI);
        k.spot("hack", [0, ICE, playerZ]);
        k.spot("puck", [0, ICE, playerZ - 1]);
        k.asset("hockeyPuck", { p: [0, ICE, playerZ - 1] }, { variant: "ice" });
        blobShadow(k, 0, playerZ - 1, 0.065, my + 2e-3);
        const shots = [];
        for (let i = 0; i < 5; i++) {
          const a = -0.7 + i * 0.35;
          shots.push([Math.sin(a) * 8.2, ICE, goalZ + Math.cos(a) * 8.2]);
        }
        k.spotList("shots", shots);
        const spare = [];
        for (let i = 0; i < 4; i++) spare.push([-1.6 + i * 0.34 + k.range(-0.05, 0.05), ICE, playerZ - 1.3 + k.range(-0.12, 0.12)]);
        for (const p of spare) puck(k, p[0], my + 1e-3, p[2]);
        k.spotList("stones", spare);
        k.spotList("queue", k.line([W / 2 - 1.4, ICE, playerZ + 1.5], [0, 0, 1.3], 4));
        const cones = [[1.3, playerZ - 3.6], [-1.1, playerZ - 5.6], [1.1, playerZ - 7.6], [-0.9, playerZ - 9.6], [-fx - 1.2, ezZ + 1.8], [-fx + 1.4, ezZ + 2.4]];
        for (const [x, z] of cones) cone(k, x, my + 1e-3, z);
      } else {
        const sheets = [-4.7, 0, 4.7];
        let house = [0, ICE, -8];
        let hack = [0, ICE, 6];
        for (const x of sheets) {
          const sh = k.asset("curlingSheet", { p: [x, ICE, -2] }, { variant: "short" });
          if (x === 0 && sh) {
            sh.updateMatrixWorld(true);
            const h = anchorPosition(sh, "house");
            const c = anchorPosition(sh, "hack");
            if (h) house = [h.x, h.y, h.z];
            if (c) hack = [c.x, c.y, c.z];
          }
        }
        playerZ = hack[2] + 0.45;
        k.spot("work", house);
        k.spot("house", house);
        k.spot("goal", house);
        k.spot("crease", house);
        k.spot("hack", hack);
        k.spot("puck", [hack[0], hack[1], hack[2] - 0.6]);
        k.spot("player", [hack[0], ICE, playerZ], Math.PI);
        k.spot("customer", [house[0] + 0.5, ICE, house[2] - 2], 0);
        const st = [];
        for (let i = 0; i < 8; i++) st.push([hack[0] + (i < 4 ? -1.75 : 1.75), hack[1], hack[2] - 0.9 - i % 4 * 0.42]);
        k.instances("curlingStone", st.slice(0, 4).map((p) => ({ p, ry: Math.PI })), { variant: "red" });
        k.instances("curlingStone", st.slice(4).map((p) => ({ p, ry: Math.PI })), { variant: "yellow" });
        for (const p of st) blobShadow(k, p[0], p[2], 0.2, p[1] + 4e-3);
        k.spotList("stones", st);
        k.spotList("shots", [[hack[0], hack[1], hack[2] - 0.6], [hack[0] - 0.5, hack[1], hack[2] - 0.6], [hack[0] + 0.5, hack[1], hack[2] - 0.6]]);
        k.spotList("queue", k.line([hack[0] + 1.6, ICE, hack[2] + 0.8], [0, 0, 0.9], 3));
        k.instances("broom", [{ p: [1.05, hack[1] + 0.02, hack[2] - 0.5], rx: Math.PI / 2, ry: 0.35 }, { p: [-1.1, hack[1] + 0.02, hack[2] - 0.8], rx: Math.PI / 2, ry: -0.25 }], { variant: "curling" });
      }
      k.spot("centerIce", [0, ICE, 0]);
      k.spot("ui", [-2.4, 1.9, playerZ - 3.6]);
      const bx = W / 2 + 0.12;
      const mx = (p) => p;
      const PH = 1.45;
      const benchPts = [];
      const figRnd = () => k.rnd();
      const coaches = [];
      [[-(benchLen / 2 + 0.3), TEAM_RED], [benchLen / 2 + 0.3, TEAM_BLUE]].forEach(([cz, team]) => {
        k.geo(new BoxGeometry(1.95, 0.06, benchLen), "rubber.black", { p: mx([bx + 0.975, 0.03, cz]) });
        k.geo(cbox(0.08, PH, benchLen + 0.08, 1317931), "vc.satin", { p: mx([bx + 1.95, PH / 2, cz]) });
        for (const e of [-1, 1]) k.geo(cbox(1.95, PH, 0.08, 1317931), "vc.satin", { p: mx([bx + 0.975, PH / 2, cz + e * benchLen / 2]) });
        k.geo(cbox(0.1, 0.32, benchLen + 0.1, team), "vc.satin", { p: mx([bx + 1.95, PH - 0.16, cz]) });
        for (const e of [-1, 1]) k.geo(cbox(1.95, 0.32, 0.1, team), "vc.satin", { p: mx([bx + 0.975, PH - 0.16, cz + e * benchLen / 2]) });
        k.geo(cbox(0.12, 0.05, benchLen + 0.12, 16053492), "vc.satin", { p: mx([bx + 1.95, PH + 0.025, cz]) });
        k.geo(cbox(0.02, 0.08, benchLen - 0.2, 16053492), "vc.satin", { p: mx([bx + 1.9, PH - 0.42, cz]) });
        const sx = W / 2 + 0.85;
        k.geo(new BoxGeometry(0.42, 0.05, benchLen - 0.25), "wood.mid", { p: mx([sx, 0.45, cz]) });
        k.geo(new BoxGeometry(0.05, 0.28, benchLen - 0.25), "wood.mid", { p: mx([sx + 0.24, 0.66, cz]) });
        for (let t = -benchLen / 2 + 0.3; t <= benchLen / 2 - 0.29; t += (benchLen - 0.6) / 3) k.geo(new BoxGeometry(0.06, 0.43, 0.06), "metal.dark", { p: mx([sx, 0.215, cz + t]) });
        for (const e of [-1, 1]) k.geo(new BoxGeometry(0.014, 0.8, 0.02), "paint.dark", { p: mx([W / 2 - 4e-3, 0.55, cz + e * (benchLen / 2 - 0.15)]) });
        const nSeat = Math.floor((benchLen - 0.4) / 0.5);
        for (let i = 0; i < nSeat; i++) {
          const z = cz - benchLen / 2 + 0.45 + i * 0.5;
          if (i % 2 === 1) {
            benchPts.push(mx([sx, 0.475, z]));
            continue;
          }
          k.geo(seatedFigure(figRnd, team), "vc.satin", { p: mx([sx, 0.475, z]), r: [0, -Math.PI / 2 + k.range(-0.15, 0.15), 0] });
        }
        coaches.push({ p: mx([bx + 1.55, 0.06, cz + k.range(-1, 1)]), ry: -Math.PI / 2 });
        for (let i = 0; i < k.n(4, 2); i++) stick(k, bx + 0.32, cz - benchLen / 2 + 0.5 + i * 0.75 + k.range(-0.1, 0.1), -1, k.range(-0.15, 0.15), team);
      });
      k.spotList("bench", benchPts);
      k.geo(cbox(0.08, 1.1, 6, 2830134), "vc.satin", { p: [-W / 2 - 2.35, 0.55, 0] });
      k.geo(new BoxGeometry(1.2, 0.9, 1.6), "paint.dark", { p: [-W / 2 - 1.6, 0.45, 0] });
      k.geo(new BoxGeometry(0.42, 0.05, 2.2), "wood.mid", { p: [-W / 2 - 0.85, 0.45, -2.2] });
      k.geo(new BoxGeometry(0.42, 0.05, 2.2), "wood.mid", { p: [-W / 2 - 0.85, 0.45, 2.2] });
      const seats = [];
      const sideLen = L - 4;
      const endLen = W - 2;
      seats.push(...stand(k, W / 2 + G, 0, -Math.PI / 2, sideLen, rows, 0));
      seats.push(...stand(k, -W / 2 - G, 0, Math.PI / 2, sideLen, rows, 2));
      seats.push(...stand(k, 0, -L / 2 - G, 0, endLen, rows, 1));
      seats.push(...stand(k, 0, L / 2 + G, Math.PI, endLen, rows, 3));
      const standing = [];
      for (const s of seats) {
        const rate = (s.row < 4 ? 0.17 : s.row < 6 ? 0.1 : 0.05) * k.density;
        if (!k.chance(rate)) continue;
        if (s.row <= 1 && k.chance(0.05)) {
          standing.push({ p: [s.p[0], s.p[1] - 0.45, s.p[2]], ry: s.ry });
          continue;
        }
        k.geo(seatedFigure(figRnd), "vc.satin", { p: s.p, r: [0, s.ry, 0] });
      }
      const fans = [...coaches, ...standing.slice(0, k.n(8, 3))];
      for (let s = 0; s < 2; s++) k.instances("crowdMember", fans.filter((_, i) => i % 2 === s), { variant: "spectator", seed: 11 + s * 7 });
      const trussY = H - 2.6;
      const lampPts = [];
      for (let z = -AD / 2 + 4; z < AD / 2 - 2; z += 7) {
        k.bgGeo(new BoxGeometry(AW, 0.22, 0.22), "metal.dark", { p: [0, trussY, z] });
        k.bgGeo(new BoxGeometry(AW, 0.22, 0.22), "metal.dark", { p: [0, H - 0.3, z] });
        for (let x = -AW / 2 + 1; x < AW / 2; x += 2.4) {
          k.bgGeo(new BoxGeometry(0.08, 2.3, 0.08), "metal.dark", { p: [x, (trussY + H - 0.3) / 2, z] });
          k.bgGeo(new BoxGeometry(0.06, 3.2, 0.06), "metal.dark", { p: [x + 1.2, (trussY + H - 0.3) / 2, z], r: [0, 0, 0.8] });
        }
        if (Math.abs(z) < L / 2 + 2) for (let x = -W / 2 + 3; x <= W / 2 - 2.9; x += 5) lampPts.push([x, trussY - 0.25, z]);
      }
      for (const p of lampPts) {
        k.bgGeo(new BoxGeometry(0.7, 0.22, 0.7), "metal.dark", { p: [p[0], p[1] + 0.12, p[2]] });
        k.bgGeo(new BoxGeometry(0.6, 0.02, 0.6), colorMat(16774888, "glow"), { p: [p[0], p[1], p[2]] });
        if (Math.abs(p[2]) < L / 2 - 1.5) {
          const gl = new CircleGeometry(0.75, 18);
          gl.scale(1, 2.2, 1);
          k.bgGeo(flat(gl, p[0], my + 2e-3, p[2]), glintMaterial());
        }
      }
      const banCols = [TEAM_BLUE, TEAM_RED, 15909424, 15909424, TEAM_RED, TEAM_BLUE];
      const banX = [-11.2, -8.6, -6, 6, 8.6, 11.2];
      banCols.forEach((c, i) => {
        const x = banX[i];
        const bz = -AD / 2 + 0.05;
        k.bgGeo(cbox(1.7, 3.2, 0.03, c), "vc.satin", { p: [x, H - 4.6, bz] });
        k.bgGeo(cbox(1.72, 0.18, 0.035, 16777215), "vc.satin", { p: [x, H - 5.6, bz] });
        k.bgGeo(cbox(1.72, 0.08, 0.035, 16777215), "vc.satin", { p: [x, H - 3.2, bz] });
        k.bgGeo(new BoxGeometry(0.05, 0.05, 1.9), "metal.dark", { p: [x, H - 2.98, bz] });
      });
      const cy = H - 4.6;
      k.bgGeo(new BoxGeometry(3.4, 2.2, 3.4), "paint.dark", { p: [0, cy, 0] });
      for (let i = 0; i < 4; i++) {
        const ry = i * Math.PI / 2;
        const [x, z] = rotY(0, 1.71, ry);
        k.bgGeo(new BoxGeometry(3.1, 1.8, 0.02), "glow.screen", { p: [x, cy, z], r: [0, ry, 0] });
      }
      k.bgGeo(new CylinderGeometry(1.95, 1.95, 0.3, 24), colorMat(TEAM_RED, "glow"), { p: [0, cy - 1.3, 0] });
      k.bgGeo(new CylinderGeometry(1.95, 1.95, 0.22, 24), colorMat(TEAM_BLUE, "glow"), { p: [0, cy + 1.2, 0] });
      for (const [x, z] of [[1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]]) k.bgGeo(rod([x, cy + 1.1, z], [x, H, z], 0.02, 0.02, 4), "metal.dark");
      const standTop = 0.5 + (rows - 1) * 0.42;
      const sbZ = -AD / 2 + 0.3;
      const sb = k.asset("scoreboard", { p: [0, standTop + 0.1, sbZ] }, { variant: "arena", scale: 3.4 });
      sb?.updateMatrixWorld(true);
      const disp = sb ? anchorPosition(sb, "display") : null;
      k.spot("scoreboard", disp ? [disp.x, disp.y, disp.z] : [0, standTop + 6, sbZ]);
      k.asset("signboard", { p: [0, standTop + 1.9, -AD / 2 + 0.9] }, { variant: "fascia", scale: 2.6, params: { text: curling ? "CURLING CLUB" : "ICE ARENA" } });
      const suiteY = standTop + 2.6;
      const walls = [
        [AW / 2 - 0.06, 0, -Math.PI / 2, AD - 2],
        [-AW / 2 + 0.06, 0, Math.PI / 2, AD - 2],
        [0, AD / 2 - 0.06, Math.PI, AW - 2],
        [0, -AD / 2 + 0.06, 0, AW - 2]
      ];
      walls.forEach(([x, z, ry, len], wi) => {
        k.bgGeo(new BoxGeometry(len, 0.42, 0.04), colorMat(2780415, "glow"), { p: [x, standTop + 1.45, z], r: [0, ry, 0] });
        if (wi === 3) return;
        k.bgGeo(new BoxGeometry(len, 1.3, 0.04), colorMat(6968372, "glow"), { p: [x, suiteY, z], r: [0, ry, 0] });
        for (let t = -len / 2; t <= len / 2; t += 2.6) {
          const [ox, oz] = rotY(t, 0.03, ry);
          k.bgGeo(new BoxGeometry(0.12, 1.4, 0.06), "paint.dark", { p: [x + ox, suiteY, z + oz], r: [0, ry, 0] });
        }
      });
      k.env({ sky: 5925512, horizon: 2766160, ground: 10136251, background: 1054244, fog: { color: 1317675, near: 30, far: 90 }, ibl: 0.55 });
      k.hemi(14674175, 8030880, 0.85);
      k.sun(16777215, 1.6, [0.25, 1, 0.35], { span: Math.max(W, L) * 0.6 });
      k.lamp([0, trussY - 0.6, goalZ + 4], 16054527, 18, 22, 1.4);
      k.lamp([0, trussY - 0.6, -goalZ - 4], 16054527, 14, 22, 1.4);
    }
  }
};
export {
  iceRink
};
