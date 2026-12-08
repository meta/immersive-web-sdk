/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace
} from "@iwsdk/core";
import { makeAsset } from "../asset.js";
import { lathe, merge, paint, rbox, rod, xf } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, M } from "../look.js";
const ORANGE = 15759902;
const YELLOW = 15909424;
const BLACK = 1974050;
const STEEL = 4020851;
const JOINT = 3356220;
const GREY = 4937056;
const KRAFT = 12884588;
function vcol(g, hex) {
  return paint(g, () => hex);
}
function sv(k, g, hex, tf) {
  k.geo(vcol(g, hex), "vc.satin", tf);
}
function bv(k, g, hex, tf) {
  k.bgGeo(vcol(g, hex), "vc.satin", tf);
}
function partMesh(name, pieces) {
  const m = new Mesh(merge(pieces.map(([g, c, t]) => vcol(xf(g, t), c)), true), M("vc.satin"));
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function hazardBand(k, a, b, wd, fg = false) {
  const put = fg ? sv : bv;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.01) return;
  const ux = dx / len;
  const uz = dz / len;
  const pos = [];
  const idx = [];
  const pitch = 0.24;
  const sw = 0.12;
  const skew = wd * 0.8;
  const P = (u, v) => {
    const uu = Math.max(0, Math.min(len, u));
    pos.push(a[0] + ux * uu - uz * v, 8e-3, a[1] + uz * uu + ux * v);
  };
  for (let u = -skew; u < len; u += pitch) {
    const i = pos.length / 3;
    P(u, -wd / 2);
    P(u + sw, -wd / 2);
    P(u + sw + skew, wd / 2);
    P(u + skew, wd / 2);
    idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const nor = new Float32Array(pos.length);
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  put(k, g, YELLOW);
  put(k, new BoxGeometry(wd, 4e-3, len), BLACK, { p: [(a[0] + b[0]) / 2, 4e-3, (a[1] + b[1]) / 2], r: [0, Math.atan2(ux, uz), 0] });
}
function floorLine(k, a, b, wd, hex) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  bv(k, new BoxGeometry(wd, 4e-3, Math.hypot(dx, dz)), hex, { p: [(a[0] + b[0]) / 2, 5e-3, (a[1] + b[1]) / 2], r: [0, Math.atan2(dx, dz), 0] });
}
const GLOW = {};
function glow(hex) {
  return GLOW[hex] ?? (GLOW[hex] = colorMat(hex, "glow"));
}
function stackLight(k, p, live = 0) {
  const b = k.b.at({ p });
  sv(k, new CylinderGeometry(0.012, 0.012, 0.25, 6), JOINT, { p: [p[0], p[1] + 0.125, p[2]] });
  [3924842, 16756768, 16726832].forEach((c, i) => {
    if (i === live) b.add(new CylinderGeometry(0.035, 0.035, 0.07, 10), glow(c), { p: [0, 0.29 + i * 0.072, 0] });
    else sv(k, new CylinderGeometry(0.035, 0.035, 0.07, 10), (c & 16711422) >> 1, { p: [p[0], p[1] + 0.29 + i * 0.072, p[2]] });
  });
  sv(k, new CylinderGeometry(0.037, 0.037, 0.015, 10), BLACK, { p: [p[0], p[1] + 0.255, p[2]] });
  sv(k, new CylinderGeometry(0.03, 0.037, 0.02, 10), BLACK, { p: [p[0], p[1] + 0.505, p[2]] });
}
function palletStack(k, x, z, ry, layers) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx, y, lz) => [x + lx * c + lz * s, y, z - lx * s + lz * c];
  for (const sx of [-0.55, 0, 0.55]) sv(k, new BoxGeometry(0.1, 0.08, 0.8), 10517582, { p: at(sx, 0.04, 0), r: [0, ry, 0] });
  for (let i = 0; i < 6; i++) sv(k, new BoxGeometry(1.2, 0.022, 0.11), 13214318, { p: at(0, 0.091, -0.34 + i * 0.136), r: [0, ry, 0] });
  for (let l = 0; l < layers; l++)
    for (const [ox, oz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) {
      if (l === layers - 1 && k.chance(0.3)) continue;
      const j = (k.rnd() - 0.5) * 0.1;
      const y = 0.102 + l * 0.37 + 0.18;
      const shade = k.pick([KRAFT, 12291936, 13608567]);
      sv(k, new BoxGeometry(0.58, 0.36, 0.38), shade, { p: at(ox, y, oz), r: [0, ry + j, 0] });
      sv(k, new BoxGeometry(0.585, 5e-3, 0.07), 14205850, { p: at(ox, y + 0.18, oz), r: [0, ry + j, 0] });
      if (k.chance(0.5)) sv(k, new BoxGeometry(0.12, 0.08, 5e-3), 16052714, { p: at(ox + 0.1, y + 0.05, oz + 0.192), r: [0, ry + j, 0] });
    }
}
function drum(k, x, z, hex) {
  sv(k, new CylinderGeometry(0.29, 0.29, 0.86, 18), hex, { p: [x, 0.43, z] });
  for (const y of [0.29, 0.58]) sv(k, new CylinderGeometry(0.297, 0.297, 0.025, 18), hex, { p: [x, y, z] });
  sv(k, new CylinderGeometry(0.285, 0.285, 0.012, 18), 3159613, { p: [x, 0.866, z] });
  sv(k, new CylinderGeometry(0.03, 0.03, 0.02, 8), 12633288, { p: [x + 0.17, 0.875, z + 0.05] });
}
function sortBin(k, p, hex, part) {
  const b = k.b.at({ p });
  const W = 0.36;
  const D = 0.42;
  const H = 0.24;
  const pieces = [
    [new BoxGeometry(W, 0.014, D), { p: [0, 7e-3, 0] }],
    [new BoxGeometry(W, H, 0.014), { p: [0, H / 2, -D / 2] }],
    [new BoxGeometry(W, H * 0.55, 0.014), { p: [0, H * 0.55 / 2, D / 2] }],
    [new BoxGeometry(0.014, H, D), { p: [-W / 2, H / 2, 0] }],
    [new BoxGeometry(0.014, H, D), { p: [W / 2, H / 2, 0] }],
    [new BoxGeometry(W + 0.02, 0.02, 0.03), { p: [0, H, -D / 2] }]
  ];
  for (const [g, t] of pieces) b.add(vcol(g, hex), "vc.satin", t);
  b.add(vcol(new BoxGeometry(0.02, 0.32, 0.02), JOINT), "vc.satin", { p: [0, H + 0.16, -D / 2 - 0.02] });
  b.add(vcol(rbox(0.26, 0.14, 0.02, 6e-3), hex), "vc.satin", { p: [0, H + 0.34, -D / 2 - 0.02] });
  b.add(vcol(new BoxGeometry(0.16, 0.05, 4e-3), 16052714), "vc.satin", { p: [0, H * 0.3, D / 2 + 9e-3] });
  for (let i = 0; i < 6; i++) {
    const g = part === 0 ? new CylinderGeometry(0.035, 0.035, 0.03, 10) : part === 1 ? rbox(0.08, 0.05, 0.06, 0.01) : part === 2 ? new CylinderGeometry(0.012, 0.012, 0.14, 6) : rbox(0.07, 0.07, 0.07, 0.015);
    const c = part === 0 ? 9278362 : part === 1 ? ORANGE : part === 2 ? 12633288 : 2764083;
    b.add(vcol(g, c), "vc.satin", { p: [-0.1 + i % 3 * 0.1, 0.04 + Math.floor(i / 3) * 0.04, -0.08 + i % 2 * 0.12], r: part === 2 ? [Math.PI / 2, i, 0] : [0, i, 0] });
  }
}
function rejectChute(k, p, drop, run) {
  const a = Math.atan2(drop, run);
  const L = Math.hypot(drop, run) + 0.06;
  const t = k.b.at({ p, r: [a, 0, 0] });
  const W = 0.32;
  t.add(vcol(new BoxGeometry(W, 0.015, L), 13116959), "vc.satin", { p: [0, 0, L / 2 - 0.03] });
  const n = Math.max(3, Math.round(L / 0.09));
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) t.add(vcol(new BoxGeometry(0.014, 0.12, L / n), i % 2 ? BLACK : YELLOW), "vc.satin", { p: [s * (W / 2 + 7e-3), 0.06, -0.03 + L / n * (i + 0.5)] });
  const tz = p[2] + run + 0.12;
  const tb = k.b.at({ p: [p[0], 0, tz] });
  const TW = 0.46;
  const TD = 0.42;
  const TH = p[1] - drop - 0.06;
  tb.add(vcol(new BoxGeometry(TW, 0.03, TD), 10362136), "vc.satin", { p: [0, 0.015, 0] });
  for (const s of [-1, 1]) {
    tb.add(vcol(new BoxGeometry(TW, TH, 0.02), 14169130), "vc.satin", { p: [0, TH / 2, s * (TD / 2)] });
    tb.add(vcol(new BoxGeometry(0.02, TH, TD), 14169130), "vc.satin", { p: [s * (TW / 2), TH / 2, 0] });
  }
  for (let i = 0; i < 5; i++) tb.add(vcol(new BoxGeometry(0.07, 0.07, 3e-3), i % 2 ? BLACK : YELLOW), "vc.satin", { p: [-0.18 + i * 0.09, TH - 0.06, TD / 2 + 0.012], r: [0, 0, Math.PI / 4] });
  tb.add(vcol(new BoxGeometry(0.26, 0.08, 4e-3), 16052714), "vc.satin", { p: [0, TH * 0.45, TD / 2 + 0.012] });
  tb.add(vcol(new BoxGeometry(0.2, 0.025, 5e-3), 13116959), "vc.satin", { p: [0, TH * 0.45, TD / 2 + 0.015] });
  return [p[0], TH, tz];
}
function binStand(k, x, z, len, y) {
  sv(k, rbox(len, 0.03, 0.48, 6e-3), 8226704, { p: [x, y - 0.015, z] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) sv(k, new BoxGeometry(0.035, y - 0.03, 0.035), GREY, { p: [x + sx * (len / 2 - 0.04), (y - 0.03) / 2, z + sz * 0.2] });
  sv(k, new BoxGeometry(len - 0.08, 0.025, 0.4), 6121072, { p: [x, 0.16, z] });
}
function slatTexture() {
  const W = 16;
  const H = 32;
  const data = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W;
      const v = (j + 0.5) / H;
      const edge = u < 0.07 || u > 0.93;
      const c = edge ? 0.13 : v < 0.12 ? 0.34 : v < 0.17 ? 0.1 : 0.2;
      const o = (j * W + i) * 4;
      data[o] = data[o + 1] = Math.round(c * 255);
      data[o + 2] = Math.round(c * 1.05 * 255);
      data[o + 3] = 255;
    }
  const t = new DataTexture(data, W, H, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
function torso(k, p, ry, stage) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(vcol(rbox(0.24, 0.04, 0.24, 0.01), 7041916), "vc.satin", { p: [0, 0.02, 0] });
  b.add(vcol(rbox(0.2, 0.22, 0.16, 0.03), stage > 0 ? ORANGE : 12172996), "vc.satin", { p: [0, 0.15, 0] });
  for (const s of [-1, 1]) b.add(vcol(new CylinderGeometry(0.035, 0.035, 0.03, 10), JOINT), "vc.satin", { p: [s * 0.115, 0.2, 0], r: [0, 0, Math.PI / 2] });
  if (stage > 1) {
    b.add(vcol(rbox(0.14, 0.1, 0.12, 0.025), ORANGE), "vc.satin", { p: [0, 0.32, 0] });
    b.add(new BoxGeometry(0.1, 0.025, 0.01), glow(6283519), { p: [0, 0.33, 0.062] });
  }
  b.add(new BoxGeometry(0.06, 0.06, 0.01), glow(stage > 1 ? 6022010 : 16756768), { p: [0, 0.16, 0.082] });
}
function robotArm(k, p, facing, pedH = 0.45) {
  const L1 = 0.78;
  const L2 = 0.82;
  const sb = k.b.at({ p, r: [0, facing, 0] });
  sb.add(vcol(rbox(0.62, 0.03, 0.62, 0.01), GREY), "vc.satin", { p: [0, 0.015, 0] });
  sb.add(vcol(rbox(0.46, pedH - 0.05, 0.46, 0.02), STEEL), "vc.satin", { p: [0, 0.03 + (pedH - 0.05) / 2, 0] });
  sb.add(vcol(rbox(0.5, 0.06, 0.5, 0.01), YELLOW), "vc.satin", { p: [0, pedH - 0.03, 0] });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sb.add(vcol(new CylinderGeometry(0.018, 0.018, 0.03, 6), 13685976), "vc.satin", { p: [sx * 0.26, 0.04, sz * 0.26] });
  sb.add(vcol(rbox(0.12, 0.16, 0.08, 0.01), BLACK), "vc.satin", { p: [0, 0.22, -0.25] });
  sb.add(vcol(new CylinderGeometry(0.045, 0.045, 0.03, 10), BLACK), "vc.satin", { p: [0.19, pedH + 0.015, -0.19] });
  sb.add(new CylinderGeometry(0.035, 0.04, 0.09, 10), glow(16752672), { p: [0.19, pedH + 0.075, -0.19] });
  const root = new Group();
  root.name = "factory-arm";
  root.position.set(p[0], p[1] + pedH, p[2]);
  root.rotation.y = facing;
  const yaw = new Group();
  root.add(yaw);
  yaw.add(
    partMesh("arm-turret", [
      [new CylinderGeometry(0.245, 0.245, 0.035, 20), JOINT, { p: [0, 0.0175, 0] }],
      [new CylinderGeometry(0.2, 0.23, 0.16, 20), ORANGE, { p: [0, 0.11, 0] }],
      [rbox(0.3, 0.32, 0.34, 0.06), ORANGE, { p: [0, 0.34, 0.02] }],
      [new CylinderGeometry(0.13, 0.13, 0.42, 16), JOINT, { p: [0, 0.5, 0], r: [0, 0, Math.PI / 2] }],
      [new CylinderGeometry(0.07, 0.07, 0.16, 12), JOINT, { p: [-0.2, 0.33, -0.05], r: [0, 0, Math.PI / 2] }]
    ])
  );
  const upper = new Group();
  upper.position.set(0, 0.5, 0);
  yaw.add(upper);
  upper.add(
    partMesh("arm-upper", [
      [rbox(0.17, L1 - 0.1, 0.22, 0.05), ORANGE, { p: [0.16, L1 / 2, 0] }],
      [rbox(0.06, L1 * 0.6, 0.12, 0.02), 14181914, { p: [0.255, L1 / 2, 0] }],
      [new CylinderGeometry(0.11, 0.11, 0.3, 16), JOINT, { p: [0.08, L1, 0], r: [0, 0, Math.PI / 2] }],
      [new CylinderGeometry(0.06, 0.06, 0.06, 10), JOINT, { p: [0.27, 0, 0], r: [0, 0, Math.PI / 2] }]
    ])
  );
  const strip = new Mesh(new BoxGeometry(0.012, L1 * 0.5, 0.05), glow(6283519));
  strip.position.set(0.29, L1 / 2, 0);
  upper.add(strip);
  const fore = new Group();
  fore.position.set(0, L1, 0);
  upper.add(fore);
  fore.add(
    partMesh("arm-fore", [
      [rbox(0.2, 0.2, 0.34, 0.05), ORANGE, { p: [0, 0, -0.06] }],
      [rbox(0.13, 0.13, L2 - 0.2, 0.035), ORANGE, { p: [0, 0, (L2 - 0.2) / 2 + 0.08] }],
      [new CylinderGeometry(0.075, 0.075, 0.16, 12), JOINT, { p: [0, 0, -0.26], r: [Math.PI / 2, 0, 0] }],
      [new CylinderGeometry(0.055, 0.055, 0.15, 12), JOINT, { p: [0, 0, L2], r: [0, 0, Math.PI / 2] }],
      [rbox(0.04, 0.05, 0.3, 0.01), JOINT, { p: [0, 0.09, 0.3] }]
    ])
  );
  const wrist = new Group();
  wrist.position.set(0, 0, L2);
  fore.add(wrist);
  wrist.add(
    partMesh("arm-tool", [
      [new CylinderGeometry(0.045, 0.05, 0.1, 12), JOINT, { p: [0, -0.06, 0] }],
      [rbox(0.16, 0.04, 0.06, 0.01), JOINT, { p: [0, -0.13, 0] }],
      [rbox(0.02, 0.1, 0.045, 5e-3), 14080735, { p: [-0.05, -0.2, 0] }],
      [rbox(0.02, 0.1, 0.045, 5e-3), 14080735, { p: [0.05, -0.2, 0] }]
    ])
  );
  const ring = new Mesh(new CylinderGeometry(0.052, 0.052, 0.018, 14), glow(6283519));
  ring.position.set(0, -0.09, 0);
  wrist.add(ring);
  k.add(root);
  return { yaw, upper, fore, wrist, base: p, facing, L1, L2, shoulderY: p[1] + pedH + 0.5, tool: 0.26 };
}
function poseArm(a, yaw, r, y) {
  a.yaw.rotation.y = yaw;
  const h = y + a.tool - a.shoulderY;
  const d = Math.min(Math.max(Math.hypot(r, h), 0.2), a.L1 + a.L2 - 0.01);
  const phi = Math.atan2(r, h);
  const alpha = Math.acos(Math.min(1, Math.max(-1, (a.L1 * a.L1 + d * d - a.L2 * a.L2) / (2 * a.L1 * d))));
  const s = phi - alpha;
  const f = Math.atan2(-(h - a.L1 * Math.cos(s)), r - a.L1 * Math.sin(s));
  a.upper.rotation.x = s;
  a.fore.rotation.x = f - s;
  a.wrist.rotation.x = -f;
  const wy = a.facing + yaw;
  return [a.base[0] + Math.sin(wy) * r, y, a.base[2] + Math.cos(wy) * r];
}
function conveyors(k, variant, places, out) {
  let ref;
  try {
    ref = makeAsset("conveyorBelt", { variant })?.getObjectByName("belt");
  } catch {
    ref = void 0;
  }
  const g = k.instances("conveyorBelt", places, { variant, slots: { motor: STEEL } });
  const m = g?.getObjectByName("belt");
  if (!m || !m.isMesh) return;
  const src = m.material;
  if (!src.map) return;
  const own = src.clone();
  const tex = slatTexture();
  tex.repeat.copy(src.map.repeat);
  own.map = tex;
  m.material = own;
  out.push({ m, reps: Number(ref?.userData.beltRepeats ?? 1), len: Number(ref?.userData.beltLength ?? 3) });
}
function highBay(k, x, z, ceil, y) {
  bv(k, new CylinderGeometry(0.012, 0.012, ceil - y, 5), JOINT, { p: [x, (ceil + y) / 2, z] });
  bv(k, lathe([[0.04, 0.32], [0.09, 0.3], [0.3, 0.06], [0.32, 0], [0.29, 0], [0.08, 0.27], [0, 0.29]], 16), 5264990, { p: [x, y - 0.32, z] });
  k.bgGeo(new CylinderGeometry(0.28, 0.28, 0.02, 16), glow(16774364), { p: [x, y - 0.31, z] });
}
const factoryLine = {
  factoryLine: {
    desc: "Robot assembly factory hall: a conveyor belt loop (scrolling slat belts) with orange six-axis robotic arms (animated, amber beacons) working over it, half-built robot torsos riding the near run and packed boxes on the far run, four colour-coded sorting totes and a hazard-striped red reject chute at the exit, a control pedestal with e-stop, buttons and toggle switch, yellow / black hazard bands on a grey epoxy floor, steel columns and roof trusses, an overhead gantry crane, high-bay lamps and skylights, storage racks, pallet staging, drums, a roller loading door with a dispatch pickup counter and queue markings, an andon board, a QC bay of finished factory robots and a production screen",
    tags: ["factory", "conveyor", "assembly line", "robot", "robotic arm", "industrial", "warehouse", "production", "manufacturing", "machine", "sorting", "packing", "indoor"],
    theme: "casual",
    size: [14, 11],
    spots: {
      player: "operator station at the near run of the conveyor loop (feet)",
      work: "belt surface right in front of the player (0.85 m); items pass here right to left",
      customer: "delivery driver at the dispatch pickup counter by the loading door, facing the counter",
      queue: "pickup line on the painted floor boxes by the loading door (feet)",
      ui: "above the line, left of the operator, eye height",
      belt: "conveyor loop centre line on the belt surface, in travel order (list); the near run passes the player right to left",
      entry: "upstream end of the near run (items arrive here, right of the player)",
      exit: "downstream end of the near run (left of the player)",
      arms: "robot arm gripper tips at their rest pose (list, over the belts)",
      bins: "four colour-coded sorting totes at belt height along the exit side, blue / green / purple / white (inside points, list)",
      reject: "top of the red hazard-striped reject chute beside the operator (drop rejects here)",
      stop: "red mushroom emergency-stop button on the control pedestal",
      buttons: "green start / red stop buttons on the control pedestal (list)",
      lever: "line toggle switch on the control pedestal",
      dock: "loading door floor centre (deliveries, pallets)",
      counter: "dispatch pickup counter top by the loading door",
      crane: "overhead crane hook"
    },
    build(k) {
      const { w, d } = k;
      const H = 7;
      const mr = k.mr;
      const zn = mr ? 0 : 1.2;
      const zf = zn - 2;
      const zm = zn - 1;
      const belts = [];
      const yS = 0.855;
      const yC = 0.825;
      const beltPts = [];
      if (mr) {
        conveyors(k, "straight", [{ p: [0, 0, zn], ry: Math.PI / 2 }], belts);
        for (let i = 0; i <= 8; i++) beltPts.push([1.35 - 2.7 * i / 8, yS, zn]);
      } else {
        conveyors(k, "straight", [
          { p: [1.5, 0, zn], ry: -Math.PI / 2 },
          { p: [-1.5, 0, zn], ry: -Math.PI / 2 },
          { p: [-1.5, 0, zf], ry: Math.PI / 2 },
          { p: [1.5, 0, zf], ry: Math.PI / 2 }
        ], belts);
        conveyors(k, "curved", [
          { p: [-3, 0, zn], ry: -Math.PI / 2 },
          { p: [-4, 0, zm], ry: Math.PI },
          { p: [3, 0, zf], ry: Math.PI / 2 },
          { p: [4, 0, zm], ry: 0 }
        ], belts);
        for (let i = 0; i <= 6; i++) beltPts.push([3 - i, yS, zn]);
        for (let i = 1; i < 8; i++) {
          const a = i / 8 * Math.PI;
          beltPts.push([-3 - Math.sin(a), yC, zm + Math.cos(a)]);
        }
        for (let i = 0; i <= 6; i++) beltPts.push([-3 + i, yS, zf]);
        for (let i = 1; i < 8; i++) {
          const a = i / 8 * Math.PI;
          beltPts.push([3 + Math.sin(a), yC, zm - Math.cos(a)]);
        }
      }
      k.spotList("belt", beltPts);
      k.spot("entry", mr ? [1.25, yS, zn] : [2.7, yS, zn]);
      k.spot("exit", mr ? [-1.25, yS, zn] : [-2.7, yS, zn]);
      const px = mr ? -0.3 : -1.35;
      k.spot("work", [px, yS, zn]);
      k.spot("player", [px, 0, zn + 1.1], Math.PI);
      if (belts.length) {
        k.animate((t) => {
          for (const b of belts) {
            const map = b.m.material.map;
            if (map) map.offset.y = (mr ? 1 : -1) * (t * 0.35 / b.len % 1) * b.reps;
          }
        });
      }
      const armDefs = mr ? [{ p: [0.75, 0, zn - 0.68], facing: 0, reach: 0.66, ped: 0.4 }] : [
        { p: [-0.1, 0, zm], facing: Math.PI, reach: 0.95, ped: 0.45 },
        { p: [1.9, 0, zm], facing: 0, reach: 0.95, ped: 0.45 },
        { p: [-2.3, 0, zf - 1.15], facing: 0, reach: 0.95, ped: 0.45 }
      ];
      const arms = armDefs.map((a) => robotArm(k, a.p, a.facing, a.ped));
      const armTips = [];
      const phases = [0.4, 2.3, 4.2];
      const poseAll = (t) => {
        arms.forEach((a, i) => {
          const c = t * 0.9 + phases[i % 3];
          const dip = Math.max(0, Math.sin(c * 2 - 0.6));
          const r = armDefs[i].reach;
          const tip = poseArm(a, Math.sin(c) * 0.5, r + 0.08 * Math.cos(c * 2), yS + 0.07 + 0.22 * (1 - dip));
          if (t === 0) armTips.push(tip);
        });
      };
      poseAll(0);
      k.spotList("arms", armTips);
      k.animate(poseAll);
      const prods = mr ? [[0.9, zn, 0], [0.25, zn, 1], [-1, zn, 2]] : [[2.5, zn, 0], [1.4, zn, 1], [0.3, zn, 1], [-0.95, zn, 2], [-2.3, zn, 2]];
      prods.forEach(([x, z, st], i) => torso(k, [x, yS, z], i % 3 * 0.25 - 0.25, st));
      const boxes = mr ? [[-0.55, zn, 0.2]] : [[-3.75, zm + 0.3, 0.9], [-2.2, zf, 0.3], [-0.6, zf, -0.1], [1, zf, 0.2], [2.5, zf, -0.2], [3.8, zm - 0.4, -0.4]];
      for (const [x, z, ry] of boxes) {
        const y = Math.abs(x) > 3 ? yC : yS;
        sv(k, new BoxGeometry(0.24, 0.17, 0.24), KRAFT, { p: [x, y + 0.085, z], r: [0, ry, 0] });
        sv(k, new BoxGeometry(0.245, 5e-3, 0.05), 14205850, { p: [x, y + 0.172, z], r: [0, ry, 0] });
        sv(k, new BoxGeometry(0.08, 0.06, 4e-3), 16052714, { p: [x + Math.sin(ry) * 0.123, y + 0.09, z + Math.cos(ry) * 0.123], r: [0, ry, 0] });
      }
      const edgeZ = zn + 0.36;
      const chuteX = px - 0.85;
      const rejTop = [chuteX, 0.8, edgeZ];
      rejectChute(k, rejTop, 0.26, 0.42);
      k.spot("reject", [chuteX, 0.86, edgeZ + 0.12]);
      const binZ = zn + 0.64;
      const binTop = 0.6;
      const binColors = [3108816, 3122522, 8015824, 15001578];
      const bx0 = chuteX - 0.55;
      const binXs = binColors.map((_, i) => bx0 - i * 0.42);
      binStand(k, (binXs[0] + binXs[3]) / 2, binZ, 0.42 * 4 + 0.06, binTop);
      const binPts = [];
      binXs.forEach((x, i) => {
        sortBin(k, [x, binTop, binZ], binColors[i], i);
        binPts.push([x, binTop + 0.12, binZ]);
      });
      k.spotList("bins", binPts);
      const cpx = px + 1.2;
      const cpz = zn + 0.85;
      const cpy = -0.45;
      const tilt = 0.35;
      {
        const b = k.b.at({ p: [cpx, 0, cpz], r: [0, cpy, 0] });
        b.add(vcol(rbox(0.36, 0.03, 0.36, 8e-3), GREY), "vc.satin", { p: [0, 0.015, 0] });
        b.add(vcol(rbox(0.12, 0.9, 0.12, 0.02), YELLOW), "vc.satin", { p: [0, 0.48, 0] });
        b.add(vcol(rbox(0.44, 0.14, 0.3, 0.02), 3027e3), "vc.satin", { p: [0, 0.98, 0], r: [tilt, 0, 0] });
      }
      const panelTop = (lx2, lz, lift = 0.07) => {
        const c = Math.cos(cpy);
        const s = Math.sin(cpy);
        const y = 0.98 + lift / Math.cos(tilt) - lz * Math.tan(tilt);
        return [cpx + lx2 * c + lz * s, y, cpz - lx2 * s + lz * c];
      };
      const stopP = panelTop(-0.11, 0);
      const btnG = panelTop(0.05, 0.05);
      const btnR = panelTop(0.15, 0.05);
      const levP = panelTop(0.1, -0.07);
      k.asset("arcadeButton", { p: stopP, ry: cpy, rx: tilt }, { variant: "mushroom" });
      for (const [q, c] of [[btnG, 3924842], [btnR, 16726832]]) {
        const b = k.b.at({ p: q, r: [tilt, cpy, 0] });
        b.add(vcol(new CylinderGeometry(0.035, 0.038, 0.02, 14), BLACK), "vc.satin", { p: [0, 0.01, 0] });
        b.add(new CylinderGeometry(0.026, 0.026, 0.022, 14), glow(c), { p: [0, 0.025, 0] });
      }
      k.asset("controlLever", { p: levP, ry: cpy, rx: tilt - Math.PI / 2, s: 0.45 }, { variant: "toggle", state: { position: 1 } });
      k.spot("stop", [stopP[0], stopP[1] + 0.06, stopP[2]]);
      k.spotList("buttons", [[btnG[0], btnG[1] + 0.04, btnG[2]], [btnR[0], btnR[1] + 0.04, btnR[2]]]);
      k.spot("lever", [levP[0], levP[1] + 0.06, levP[2]]);
      k.geo(rbox(1.1, 0.02, 0.8, 8e-3), "rubber.black", { p: [px + 0.05, 0.01, zn + 1.05] });
      for (const dz of [0.4, -0.4]) sv(k, rbox(1.14, 0.022, 0.05, 6e-3), YELLOW, { p: [px + 0.05, 0.011, zn + 1.05 + dz] });
      if (mr) {
        const mx0 = binXs[3] - 0.32;
        const mx1 = 1.85;
        const mz0 = zn - 1.1;
        const mz1 = zn + 0.98;
        hazardBand(k, [mx0, mz0], [mx1, mz0], 0.1, true);
        hazardBand(k, [mx0, mz1], [px - 0.45, mz1], 0.1, true);
        hazardBand(k, [px + 0.75, mz1], [mx1, mz1], 0.1, true);
        hazardBand(k, [mx0, mz0], [mx0, mz1], 0.1, true);
        hazardBand(k, [mx1, mz0], [mx1, mz1], 0.1, true);
        k.spot("ui", [-0.9, 1.45, zn - 0.5]);
        k.spot("customer", [1.6, 0, zn - 1.5], -Math.PI / 3);
        k.spotList("queue", [[2.1, 0, zn - 1.9], [2.5, 0, zn - 2.4]]);
        k.spot("dock", [-1.6, 0, zn - 1.5]);
        k.spot("counter", [1, yS, zn]);
        k.spot("crane", [0, 2.2, zn - 0.5]);
        k.hemi(15660031, 6972504, 1);
        k.sun(16773856, 1.6, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      k.shell({
        h: H,
        wall: 7308438,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 2, colors: [9343638, 9014674, 9672345, 9146259], grout: 6119524, gap: 0.01, seed: k.seed }),
        ceiling: 3883080,
        skirting: BLACK,
        wainscot: { look: 11118754, h: 1.4 }
      });
      const back = -d / 2;
      const front = d / 2;
      const lx = -w / 2;
      const rx = w / 2;
      const ribH = H - 1.45;
      const ribY = 1.45 + ribH / 2;
      for (let x = lx + 0.25; x < rx; x += 0.5) {
        bv(k, new BoxGeometry(0.06, ribH, 0.04), 6453128, { p: [x, ribY, back + 0.02] });
        bv(k, new BoxGeometry(0.06, ribH, 0.04), 6453128, { p: [x, ribY, front - 0.02] });
      }
      for (let z = back + 0.25; z < front; z += 0.5) {
        bv(k, new BoxGeometry(0.04, ribH, 0.06), 6453128, { p: [lx + 0.02, ribY, z] });
        bv(k, new BoxGeometry(0.04, ribH, 0.06), 6453128, { p: [rx - 0.02, ribY, z] });
      }
      for (const z of [-3, 0, 3]) {
        if (Math.abs(z) > d / 2 - 1.2) continue;
        k.bgGeo(new BoxGeometry(0.05, 1, 2.2), glow(14084351), { p: [lx + 0.05, 5.4, z] });
        k.bgGeo(new BoxGeometry(0.05, 1, 2.2), glow(14084351), { p: [rx - 0.05, 5.4, z] });
      }
      const colZ = [-4.5, -1.5, 1.5, 4.5].filter((z) => Math.abs(z) < d / 2 - 0.5);
      for (const z of colZ) {
        for (const x of [lx + 0.25, rx - 0.25]) {
          sv(k, new BoxGeometry(0.3, H, 0.03), STEEL, { p: [x, H / 2, z - 0.14] });
          sv(k, new BoxGeometry(0.3, H, 0.03), STEEL, { p: [x, H / 2, z + 0.14] });
          sv(k, new BoxGeometry(0.03, H, 0.28), STEEL, { p: [x, H / 2, z] });
          for (let i = 0; i < 4; i++) sv(k, new BoxGeometry(0.33, 0.15, 0.33), i % 2 ? BLACK : YELLOW, { p: [x, 0.075 + i * 0.15, z] });
        }
      }
      for (const z of colZ) {
        bv(k, new BoxGeometry(w, 0.12, 0.12), STEEL, { p: [0, H - 0.1, z] });
        bv(k, new BoxGeometry(w, 0.1, 0.1), STEEL, { p: [0, H - 1, z] });
        for (let i = 0, x = lx + 0.5; x < rx - 0.5; x += 1, i++) {
          const ya = i % 2 ? H - 0.1 : H - 1;
          const yb = i % 2 ? H - 1 : H - 0.1;
          bv(k, rod([x, ya, z], [x + 1, yb, z], 0.025, 0.025, 4), STEEL);
        }
      }
      for (const x of [-4, 0, 4]) k.bgGeo(new BoxGeometry(1.2, 0.04, d - 0.4), glow(15266559), { p: [x, H - 0.02, 0] });
      for (const [x, z] of [[-4.2, zm], [1.8, zm], [4.6, zm], [-4.2, -3.8], [0, -3.8], [3.6, -3.8]]) highBay(k, x, z, H, 5.2);
      highBay(k, px + 0.25, zn + 0.75, H, 3.4);
      const crX = -2.6;
      const crZ = -3.7;
      for (const x of [lx + 0.5, rx - 0.5]) sv(k, new BoxGeometry(0.22, 0.32, d - 1), GREY, { p: [x, 5, 0] });
      sv(k, new BoxGeometry(w - 1.1, 0.42, 0.36), YELLOW, { p: [0, 5.35, crZ] });
      for (let x = lx + 1; x < rx - 1; x += 0.9) sv(k, new BoxGeometry(0.4, 0.43, 0.37), BLACK, { p: [x, 5.35, crZ] });
      sv(k, rbox(0.6, 0.35, 0.6, 0.03), GREY, { p: [crX, 5, crZ] });
      for (const s of [-1, 1]) sv(k, new CylinderGeometry(0.012, 0.012, 2.4, 5), JOINT, { p: [crX + s * 0.06, 3.7, crZ] });
      sv(k, rbox(0.3, 0.32, 0.16, 0.03), YELLOW, { p: [crX, 2.4, crZ] });
      sv(k, new BoxGeometry(0.31, 0.06, 0.17), BLACK, { p: [crX, 2.45, crZ] });
      sv(k, new CylinderGeometry(0.07, 0.07, 0.035, 12, 1, true), 5196615, { p: [crX, 2.12, crZ], r: [Math.PI / 2, 0, 0] });
      sv(k, rod([crX, 2.24, crZ], [crX, 2.13, crZ], 0.02, 0.02, 6), 5196615);
      k.spot("crane", [crX, 2.05, crZ]);
      palletStack(k, crX, crZ - 0.15, 0.05, 2);
      const x0 = -4.7;
      const x1 = 4.7;
      const zA = zf - 1.6;
      const zB = zn + 0.95;
      hazardBand(k, [x0, zA], [x1, zA], 0.14);
      hazardBand(k, [x0, zB], [binXs[3] - 0.3, zB], 0.14);
      hazardBand(k, [cpx + 0.35, zB], [x1, zB], 0.14);
      hazardBand(k, [x0, zA], [x0, zB], 0.14);
      hazardBand(k, [x1, zA], [x1, zB], 0.14);
      floorLine(k, [x0, zB + 1.3], [x1, zB + 1.3], 0.08, YELLOW);
      const doorX = rx - 3;
      const dw = 3.2;
      const dh = 3.6;
      {
        bv(k, new BoxGeometry(dw, dh, 0.06), 12041410, { p: [doorX, dh / 2, back + 0.03] });
        for (let y = 0.15; y < dh; y += 0.15) bv(k, new BoxGeometry(dw - 0.04, 0.025, 0.03), 9409948, { p: [doorX, y, back + 0.07] });
        for (const s of [-1, 1]) {
          sv(k, new BoxGeometry(0.22, dh + 0.3, 0.12), YELLOW, { p: [doorX + s * (dw / 2 + 0.11), (dh + 0.3) / 2, back + 0.08] });
          for (let y = 0.2; y < dh; y += 0.5) sv(k, new BoxGeometry(0.23, 0.2, 0.13), BLACK, { p: [doorX + s * (dw / 2 + 0.11), y, back + 0.08], r: [0, 0, 0.5] });
        }
        sv(k, rbox(dw + 0.5, 0.5, 0.5, 0.03), GREY, { p: [doorX, dh + 0.3, back + 0.25] });
        hazardBand(k, [doorX - dw / 2, back + 0.6], [doorX + dw / 2, back + 0.6], 0.2);
        stackLight(k, [doorX + dw / 2 + 0.35, dh - 0.4, back + 0.12], 0);
        k.spot("dock", [doorX, 0, back + 1.2]);
        palletStack(k, doorX + 0.7, back + 1.4, 0.05, 2);
      }
      const ctrX = doorX - dw / 2 - 1;
      const ctrZ = back + 1.5;
      {
        const b = k.b.at({ p: [ctrX, 0, ctrZ] });
        b.add(vcol(rbox(0.6, 0.95, 1.6, 0.02), 4150632), "vc.satin", { p: [0, 0.475, 0] });
        b.add(vcol(rbox(0.7, 0.04, 1.7, 0.01), 13225168), "vc.satin", { p: [0, 0.97, 0] });
        b.add(vcol(new BoxGeometry(0.01, 0.12, 1.5), YELLOW), "vc.satin", { p: [0.305, 0.8, 0] });
        b.add(vcol(new BoxGeometry(0.01, 0.1, 0.5), 16052714), "vc.satin", { p: [0.307, 0.55, 0] });
        for (const sz of [-0.8, 0.8]) b.add(vcol(new BoxGeometry(0.05, 1.1, 0.05), JOINT), "vc.satin", { p: [-0.25, 1.54, sz] });
        b.add(vcol(new BoxGeometry(0.06, 0.18, 1.66), YELLOW), "vc.satin", { p: [-0.25, 2.12, 0] });
        b.add(vcol(new BoxGeometry(0.065, 0.1, 1.2), BLACK), "vc.satin", { p: [-0.25, 2.12, 0] });
      }
      k.asset("cardboardBox", { p: [ctrX + 0.05, 0.99, ctrZ - 0.35], ry: 0.2 }, { variant: "small" });
      k.asset("barcodeScanner", { p: [ctrX + 0.1, 0.99, ctrZ + 0.4], ry: Math.PI / 2 }, { variant: "handheld" });
      k.spot("counter", [ctrX + 0.1, 0.99, ctrZ]);
      const custX = ctrX + 0.85;
      k.spot("customer", [custX, 0, ctrZ], -Math.PI / 2);
      const queue = [[custX + 0.7, 0, ctrZ + 0.5], [custX + 0.7, 0, ctrZ + 1.2], [custX + 0.7, 0, ctrZ + 1.9]];
      k.spotList("queue", queue);
      const boxOutline = (cx, cz, s, hex) => {
        floorLine(k, [cx - s / 2, cz - s / 2], [cx + s / 2, cz - s / 2], 0.06, hex);
        floorLine(k, [cx - s / 2, cz + s / 2], [cx + s / 2, cz + s / 2], 0.06, hex);
        floorLine(k, [cx - s / 2, cz - s / 2], [cx - s / 2, cz + s / 2], 0.06, hex);
        floorLine(k, [cx + s / 2, cz - s / 2], [cx + s / 2, cz + s / 2], 0.06, hex);
      };
      boxOutline(custX, ctrZ, 0.8, YELLOW);
      for (const q of queue) boxOutline(q[0], q[2], 0.55, 15986662);
      k.asset("infoSign", { p: [ctrX - 0.22, 2.12, ctrZ], ry: Math.PI / 2 }, { variant: "roomName", params: { text: "PICKUP" }, scale: 1.6 });
      k.asset("screen", { p: [-1.4, 2.4, back + 0.02] }, { variant: "wall75", state: { on: true } });
      k.asset("infoSign", { p: [-1.4, 4.2, back + 0.03] }, { variant: "roomName", params: { text: "ASSEMBLY LINE 1" }, scale: 2.2 });
      {
        const ax = -4.6;
        const ay = 3.2;
        sv(k, rbox(1.6, 0.7, 0.1, 0.02), 2303531, { p: [ax, ay, back + 0.06] });
        [3924842, 3924842, 16756768].forEach((c, i) => k.geo(new BoxGeometry(0.42, 0.22, 0.01), glow(c), { p: [ax - 0.5 + i * 0.5, ay + 0.15, back + 0.115] }));
        k.geo(new BoxGeometry(1.4, 0.16, 0.01), glow(16751146), { p: [ax, ay - 0.17, back + 0.115] });
        for (const s of [-1, 1]) sv(k, new BoxGeometry(0.04, 0.6, 0.04), GREY, { p: [ax + s * 0.6, ay + 0.6, back + 0.06] });
      }
      [-3.6, -2.4].forEach((z, i) => {
        k.asset("shelf", { p: [lx + 0.45, 0, z], ry: Math.PI / 2 }, { variant: "rack", seed: k.seed + i });
      });
      palletStack(k, lx + 1.45, -0.15, Math.PI / 2 + 0.06, 3);
      palletStack(k, lx + 1.45, 1.25, Math.PI / 2 - 0.05, 2);
      for (const [x, z, c] of [[lx + 1.1, 3.1, 2777008], [lx + 1.75, 3.25, 2777008], [lx + 1.4, 3.8, 12728874]]) drum(k, x, z, c);
      {
        const ex = lx + 0.3;
        const ez = -1;
        sv(k, new CylinderGeometry(0.085, 0.085, 0.45, 14), 14169130, { p: [ex, 0.55 + 0.225, ez] });
        sv(k, new CylinderGeometry(0.03, 0.06, 0.08, 10), BLACK, { p: [ex, 1.04, ez] });
        sv(k, new BoxGeometry(0.02, 0.34, 0.34), 14169130, { p: [lx + 0.06, 1.5, ez] });
        sv(k, new BoxGeometry(0.025, 0.2, 0.2), 16052714, { p: [lx + 0.06, 1.5, ez] });
      }
      const qcX = rx - 1.1;
      const qcZ0 = 0.4;
      const qcRobots = [];
      for (let i = 0; i < 3; i++) qcRobots.push({ p: [qcX, 0.12, qcZ0 - 2.4 + i * 1], ry: -Math.PI / 2 });
      sv(k, rbox(1.2, 0.12, 3.4, 0.02), GREY, { p: [qcX, 0.06, qcZ0 - 1.4] });
      k.instances("robot", qcRobots, { variant: "factory" });
      {
        const fx = qcX - 0.95;
        const z0 = qcZ0 - 3.3;
        const z1 = qcZ0 + 0.5;
        for (let i = 0; i <= 3; i++) sv(k, rbox(0.06, 1.9, 0.06, 8e-3), YELLOW, { p: [fx, 0.95, z0 + (z1 - z0) * i / 3] });
        for (let y = 0.15; y < 1.85; y += 0.1) sv(k, new BoxGeometry(0.012, 0.012, z1 - z0), 2829875, { p: [fx, y, (z0 + z1) / 2] });
        for (let z = z0; z < z1; z += 0.1) sv(k, new BoxGeometry(0.012, 1.7, 0.012), 2829875, { p: [fx, 1, z] });
        sv(k, new BoxGeometry(0.04, 0.05, z1 - z0), YELLOW, { p: [fx, 1.88, (z0 + z1) / 2] });
        sv(k, new BoxGeometry(0.02, 0.3, 0.8), 15986662, { p: [fx - 0.02, 1.55, qcZ0 - 1.4] });
        sv(k, new BoxGeometry(0.022, 0.08, 0.7), 3120730, { p: [fx - 0.025, 1.58, qcZ0 - 1.4] });
      }
      {
        const sx0 = 4.95;
        const sx1 = rx - 0.5;
        const sz0 = 1.35;
        const sz1 = front - 1.4;
        floorLine(k, [sx0, sz0], [sx1, sz0], 0.08, YELLOW);
        floorLine(k, [sx0, sz1], [sx1, sz1], 0.08, YELLOW);
        floorLine(k, [sx0, sz0], [sx0, sz1], 0.08, YELLOW);
        palletStack(k, (sx0 + sx1) / 2, sz0 + 0.65, Math.PI / 2 + 0.04, 3);
        palletStack(k, (sx0 + sx1) / 2, sz0 + 1.75, Math.PI / 2 - 0.05, 2);
        const jx = 4.3;
        const jz = sz0 + 1;
        for (const s of [-1, 1]) sv(k, new BoxGeometry(0.16, 0.07, 1.15), 14169130, { p: [jx + s * 0.2, 0.05, jz] });
        sv(k, rbox(0.62, 0.3, 0.25, 0.03), 14169130, { p: [jx, 0.2, jz + 0.65] });
        sv(k, rod([jx, 0.3, jz + 0.65], [jx, 1.15, jz + 0.95], 0.02, 0.02, 8), BLACK);
        sv(k, new BoxGeometry(0.32, 0.04, 0.04), BLACK, { p: [jx, 1.15, jz + 0.95] });
      }
      {
        const oz = front;
        k.bgGeo(new BoxGeometry(4.2, 1.4, 0.04), glow(13624565), { p: [-2.4, 2, oz - 0.04] });
        for (const x of [-4.5, -3.1, -1.7, -0.3]) bv(k, new BoxGeometry(0.08, 1.5, 0.08), 3883080, { p: [x, 2, oz - 0.07] });
        for (const y of [2.75, 1.25]) bv(k, new BoxGeometry(4.3, 0.08, 0.1), 3883080, { p: [-2.4, y, oz - 0.07] });
        sv(k, new BoxGeometry(1.2, 2.25, 0.08), 3883080, { p: [0.9, 1.125, oz - 0.05] });
        sv(k, new BoxGeometry(1, 2.1, 0.05), 8226704, { p: [0.9, 1.05, oz - 0.09] });
        k.geo(new BoxGeometry(0.25, 0.5, 0.02), glow(13624565), { p: [0.9, 1.55, oz - 0.12] });
        sv(k, new BoxGeometry(0.8, 0.05, 0.06), 13685976, { p: [0.9, 1, oz - 0.14] });
        for (let i = 0; i < 5; i++) {
          const x = 2.2 + i * 0.45;
          sv(k, new BoxGeometry(0.43, 1.85, 0.48), i % 2 ? 5930394 : 6259617, { p: [x, 0.925 + 0.08, oz - 0.26] });
          for (let v = 0; v < 3; v++) sv(k, new BoxGeometry(0.22, 0.012, 0.01), 2898502, { p: [x, 1.65 + v * 0.04, oz - 0.505] });
          sv(k, new BoxGeometry(0.03, 0.12, 0.02), 13685976, { p: [x + 0.15, 1.1, oz - 0.51] });
        }
        sv(k, new BoxGeometry(2.3, 0.08, 0.5), 2898502, { p: [2.2 + 0.9, 0.04, oz - 0.26] });
        k.asset("workbench", { p: [-5.6, 0, oz - 0.45], ry: Math.PI }, { variant: "steel" });
      }
      for (const [x, z] of [[x0, zB], [x1, zB], [x0, zA], [x1, zA], [doorX - dw / 2 - 0.3, back + 0.7], [doorX + dw / 2 + 0.3, back + 0.7]]) {
        sv(k, new CylinderGeometry(0.07, 0.07, 1, 12), YELLOW, { p: [x, 0.5, z] });
        for (const y of [0.62, 0.82]) sv(k, new CylinderGeometry(0.072, 0.072, 0.07, 12), BLACK, { p: [x, y, z] });
        sv(k, new CylinderGeometry(0.11, 0.11, 0.02, 12), GREY, { p: [x, 0.01, z] });
      }
      stackLight(k, [2.75, 1, zn - 0.5], 0);
      stackLight(k, [-3.6, 1, zm], 1);
      k.spot("ui", [px - 0.9, 1.75, zn - 0.35]);
      k.env({ sky: 14674162, horizon: 13226714, ground: 7237746, background: 2764339, fog: { color: 10134702, near: 12, far: 34 }, ibl: 0.45 });
      k.hemi(14674164, 5131078, 0.5);
      k.sun(15922431, 1.05, [-0.4, 1, 0.35], { span: 8 });
      k.lamp([px + 0.25, 3, zn + 0.75], 16761466, 26, 7, 2);
      k.lamp([0.6, 4.4, zm - 0.6], 16773334, 16, 10, 1.6);
      k.lamp([ctrX + 0.6, 2.9, ctrZ + 0.3], 16761466, 9, 5.5, 2);
    }
  }
};
export {
  factoryLine
};
