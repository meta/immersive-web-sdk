/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Box3, BoxGeometry, CircleGeometry, Color, CylinderGeometry, Vector3 } from "@iwsdk/core";
import { noise3, rbox, rod, tube } from "../core.js";
import { blob, catenary } from "../geo.js";
import { colorMat, tint } from "../look.js";
const SAND_TINT = [0.9, 0.66, 0.46];
const DESERT = 14198894;
const SPOIL = 11040842;
const STRATA = [14201466, 12880469, 11037506, 9067068, 10253904];
const hex = (c) => {
  const col = new Color(c);
  return [col.r, col.g, col.b];
};
function vbox(w, h, d, c, r = 0) {
  const g = r > 0 ? rbox(w, h, d, r) : new BoxGeometry(w, h, d);
  const rgb = hex(c);
  return tint(g, () => rgb);
}
function trenchWall(k, cx, cz, len, alongX, depth, thick, seed) {
  const bands = [0.12, 0.16, 0.14, 0.18, 1];
  let y = 0.01;
  for (let i = 0; i < bands.length && y > -depth; i++) {
    const h = Math.min(bands[i], y + depth);
    const jitter = (noise3(i, seed, 0, 3) - 0.5) * 0.03;
    const g = vbox(alongX ? len : thick + jitter, h, alongX ? thick + jitter : len, STRATA[i]);
    k.geo(g, "vc.matte", { p: [cx, y - h / 2, cz] });
    y -= h;
  }
}
const frame = (p, ry) => {
  const c = Math.cos(ry), s = Math.sin(ry);
  return (x, y, z) => [p[0] + x * c + z * s, p[1] + y, p[2] - x * s + z * c];
};
function tray(k, p, w, d, ry = 0) {
  const at = frame(p, ry);
  k.geo(rbox(w, 0.015, d, 4e-3), "wood.light", { p: at(0, 8e-3, 0), r: [0, ry, 0] });
  for (const e of [-1, 1]) {
    k.geo(rbox(w, 0.05, 0.015, 4e-3), "wood.mid", { p: at(0, 0.03, e * d / 2), r: [0, ry, 0] });
    k.geo(rbox(0.015, 0.05, d, 4e-3), "wood.mid", { p: at(e * w / 2, 0.03, 0), r: [0, ry, 0] });
  }
}
function trestle(k, p, w, d, h, ry = 0, top = true) {
  const at = frame(p, ry);
  for (const e of [-1, 1]) {
    const x = e * w / 2 - e * 0.08;
    k.geo(rod(at(x, h - 0.03, 0), at(x, 0, d / 2), 0.022, 0.022, 6), "wood.raw");
    k.geo(rod(at(x, h - 0.03, 0), at(x, 0, -d / 2), 0.022, 0.022, 6), "wood.raw");
    k.geo(rod(at(x, h * 0.35, -d / 3), at(x, h * 0.35, d / 3), 0.015, 0.015, 5), "wood.raw");
  }
  k.geo(rod(at(-w / 2 + 0.08, h - 0.04, 0), at(w / 2 - 0.08, h - 0.04, 0), 0.03, 0.03, 6), "wood.raw");
  if (top) k.geo(rbox(w, 0.035, d * 0.9, 6e-3), "wood.light", { p: at(0, h, 0), r: [0, ry, 0] });
}
function wheelbarrow(k, p, ry) {
  const at = frame(p, ry);
  const green = colorMat(4160090, "satin", true);
  const tub = new CylinderGeometry(0.36, 0.22, 0.28, 14, 1, true);
  tub.scale(1, 1, 1.35);
  k.geo(tub, green, { p: at(0, 0.5, 0), r: [0, ry, 0] });
  k.geo(new CylinderGeometry(0.22, 0.22, 0.02, 14).scale(1, 1, 1.35), green, { p: at(0, 0.37, 0), r: [0, ry, 0] });
  k.geo(blob([0.3, 0.1, 0.42], { seed: 5, amp: 0.25 }), colorMat(DESERT, "matte"), { p: at(0, 0.6, 0) });
  const wheel = new CylinderGeometry(0.17, 0.17, 0.08, 16);
  wheel.rotateZ(Math.PI / 2);
  k.geo(wheel, "rubber.black", { p: at(0, 0.17, -0.62), r: [0, ry, 0] });
  for (const e of [-1, 1]) {
    k.geo(rod(at(e * 0.05, 0.17, -0.62), at(e * 0.26, 0.55, 0.85), 0.018, 0.018, 6), "metal.dark");
    k.geo(rod(at(e * 0.2, 0.42, 0.25), at(e * 0.2, 0, 0.32), 0.015, 0.015, 5), "metal.dark");
    k.geo(rod(at(e * 0.26, 0.55, 0.85), at(e * 0.28, 0.58, 1), 0.022, 0.022, 6), "rubber.black");
  }
}
function surveyTripod(k, p) {
  const top = [p[0], p[1] + 1.35, p[2]];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.4;
    k.geo(rod(top, [p[0] + Math.cos(a) * 0.45, p[1], p[2] + Math.sin(a) * 0.45], 0.016, 0.012, 5), colorMat(15251747, "satin"));
  }
  k.geo(rbox(0.16, 0.04, 0.16, 0.01), "metal.dark", { p: [top[0], top[1] + 0.02, top[2]] });
  k.geo(rbox(0.13, 0.17, 0.11, 0.015), colorMat(15131350, "satin"), { p: [top[0], top[1] + 0.13, top[2]] });
  k.geo(new CylinderGeometry(0.035, 0.035, 0.16, 10).rotateX(Math.PI / 2), "metal.dark", { p: [top[0], top[1] + 0.18, top[2]] });
}
function sunShade(k, p, w, d, ry) {
  const at = frame(p, ry);
  const hF = 2.3, hB = 2;
  const canvas = colorMat(15326400, "matte", true);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const h = sz > 0 ? hF : hB;
      k.geo(rod(at(sx * w / 2, 0, sz * d / 2), at(sx * w / 2, h + 0.05, sz * d / 2), 0.025, 0.025, 6), "metal.brushed");
      k.geo(rod(at(sx * w / 2, h, sz * d / 2), at(sx * (w / 2 + 0.8), 0, sz * (d / 2 + 0.8)), 5e-3, 5e-3, 3), colorMat(14271642, "matte"));
    }
  const tarp = new BoxGeometry(w + 0.1, 0.01, Math.hypot(d, hF - hB) + 0.1);
  k.geo(tarp, canvas, { p: at(0, (hF + hB) / 2 + 0.02, 0), r: [Math.atan2(hF - hB, d), ry, 0] });
  for (let i = 0; i < 8; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 8);
    k.geo(new CylinderGeometry(w / 16, w / 16, 8e-3, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI), colorMat(13132858, "matte", true), { p: at(x, hF + 0.02, d / 2 + 0.05), r: [0, ry, 0] });
  }
  k.geo(new BoxGeometry(w + 0.1, 0.12, 0.01), colorMat(13132858, "matte", true), { p: at(0, hF - 0.04, d / 2 + 0.05), r: [0, ry, 0] });
}
function crate(k, p, ry) {
  const at = frame(p, ry);
  const W = 0.6, H = 0.36, Dd = 0.4;
  k.geo(new BoxGeometry(W - 0.02, H - 0.02, Dd - 0.02), "wood.light", { p: at(0, H / 2, 0), r: [0, ry, 0] });
  for (const y of [0.03, H - 0.03]) k.geo(new BoxGeometry(W + 0.01, 0.05, Dd + 0.01), "wood.mid", { p: at(0, y, 0), r: [0, ry, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(new BoxGeometry(0.04, H, 0.04), "wood.mid", { p: at(sx * W / 2, H / 2, sz * Dd / 2), r: [0, ry, 0] });
}
function ropeLine(k, pts) {
  const top = 0.85;
  const rope = colorMat(14271642, "matte");
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(1, Math.round(len / 2.1));
    for (let j = 0; j <= n; j++) {
      if (j === 0 && i > 0) continue;
      const t = j / n;
      const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      const y = k.surfaceAt(x, z);
      k.geo(rod([x, y - 0.1, z], [x, y + top, z], 0.025, 0.02, 6), "wood.raw");
      k.geo(rbox(0.06, 0.04, 0.06, 0.01), "metal.dark", { p: [x, y + top, z] });
      if (j < n) {
        const t2 = (j + 1) / n;
        const x2 = a[0] + (b[0] - a[0]) * t2, z2 = a[2] + (b[2] - a[2]) * t2;
        const y2 = k.surfaceAt(x2, z2);
        k.geo(tube(catenary([x, y + top - 0.03, z], [x2, y2 + top - 0.03, z2], 0.18, 8), 0.01, 8, 4), rope);
      }
    }
  }
}
function mesaRing(k) {
  const plain = new CircleGeometry(100, 48);
  plain.rotateX(-Math.PI / 2);
  const sandC = hex(14264946);
  k.bgGeo(tint(plain, () => sandC), "vc.flat", { p: [0, -0.45, 0] });
  const tiers = [12081716, 13597254, 14721136, 11095600];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + (noise3(i, 0, 0, 7) - 0.5) * 0.25;
    const back = 0.5 + 0.5 * Math.max(0, -Math.sin(a));
    const rr = 52 + noise3(i, 1, 0, 8) * 22;
    const R = 4 + noise3(i, 2, 0, 9) * 9;
    const H = (3 + noise3(i, 3, 0, 10) * 12) * (0.5 + back);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    let y = -0.5;
    let r = R * 1.25;
    const n = H > 9 ? 3 : 2;
    for (let t = 0; t < n; t++) {
      const h = H / n * (t === n - 1 ? 0.8 : 1.1);
      const rt = r * (t === n - 1 ? 0.92 : 0.72);
      const g = new CylinderGeometry(rt, r, h, 7, 1);
      const c0 = hex(tiers[(i + t) % tiers.length]);
      const c1 = hex(tiers[(i + t + 1) % tiers.length]);
      tint(g, (_x, yy) => yy > 0 ? c1 : c0);
      k.bgGeo(g, "vc.flat", { p: [x, y + h / 2, z], r: [0, a * 3, 0] });
      y += h;
      r = rt * 0.95;
    }
  }
}
function sieveStand(k, p, ry, h) {
  const at = frame(p, ry);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) k.geo(rod(at(sx * 0.27, h, sz * 0.2), at(sx * 0.36, 0, sz * 0.29), 0.022, 0.022, 6), "wood.raw");
  for (const sz of [-1, 1]) k.geo(rbox(0.72, 0.04, 0.05, 6e-3), "wood.mid", { p: at(0, h - 0.02, sz * 0.2), r: [0, ry, 0] });
  for (const sx of [-1, 1]) k.geo(rod(at(sx * 0.31, h * 0.4, -0.24), at(sx * 0.31, h * 0.4, 0.24), 0.014, 0.014, 5), "wood.raw");
  k.geo(blob([0.26, 0.09, 0.2], { seed: 13, amp: 0.2, detail: 1 }), colorMat(13081186, "matte"), { p: at(0.05, 0.01, 0.02) });
}
function toolTable(k, p, ry, w, d, h) {
  const at = frame(p, ry);
  trestle(k, p, w, d, h, ry, true);
  const cloth = colorMat(6124360, "matte", true);
  const top = h + 0.0175;
  k.geo(new BoxGeometry(w - 0.1, 6e-3, d * 0.9 + 0.02), cloth, { p: at(0, top + 3e-3, 0), r: [0, ry, 0] });
  k.geo(new BoxGeometry(w - 0.1, 0.24, 6e-3), cloth, { p: at(0, top - 0.12, d * 0.45 + 0.013), r: [0, ry, 0] });
  for (const e of [-1, 1]) k.geo(new BoxGeometry(6e-3, 0.18, d * 0.9 + 0.02), cloth, { p: at(e * (w / 2 - 0.05), top - 0.09, 0), r: [0, ry, 0] });
  return top + 6e-3;
}
function dirtMound(k, p, r, h, seed) {
  k.geo(blob([r, h, r * 0.85], { seed, amp: 0.12, freq: 1.2, detail: 2 }), colorMat(SPOIL, "matte"), { p: [p[0], p[1] - h * 0.35, p[2]] });
}
const digSite = {
  digSite: {
    desc: "Desert dinosaur / archaeology dig site: sunken stratified pit with a 1 m string grid on rim stakes, fossil bones half-exposed on a matrix pedestal, tool table with a cloth and tools, sieve on its stand, wheelbarrow and spoil mounds, crates and finds trays, white museum tent housing a mounted triceratops skeleton on its plinth, rope barrier, survey tripod, desert buttes and a low warm sun",
    tags: ["archaeology", "dig", "excavation", "dinosaur", "fossil", "paleontology", "desert", "museum", "sieve", "bones", "outdoor"],
    theme: "nature",
    size: [20, 20],
    spots: {
      player: "standing on the near rim of the pit looking down into the grid cells (MR: in front of the dig box)",
      work: "top of the fossil matrix pedestal in the pit (bones to brush out)",
      customer: "visitor / supervisor on the far rim of the pit, facing the player",
      queue: "visitors by the museum tent entrance",
      ui: "above the left side of the pit, eye height",
      cells: "grid cell centres on the dig surface (list, left to right, near to far)",
      finds: "half-buried bone positions on the pedestal (list)",
      tools: "tool tray on the tool table",
      sieve: "sieve mesh centre on its stand",
      table: "tool table top (left of the player on the rim)",
      tent: "museum tent entrance (ground)",
      skeleton: "mounted skeleton on its stand inside the tent (mid back)",
      plinth: "in front of the mounted skeleton, just inside the tent mouth (ground)",
      entry: "foot of the steps into the pit",
      spoil: "spoil mound (dump dug sand here)"
    },
    build(k) {
      const mr = k.mr;
      const D = mr ? 0 : 0.6;
      const floorY = -D;
      const tx0 = -3, tx1 = 3, tz0 = -5, tz1 = -1;
      const pedW = mr ? 1.3 : 2.6, pedD = mr ? 0.8 : 2;
      const pedCx = 0, pedCz = mr ? -0.45 : -3.05;
      const pedTop = mr ? 0.78 : floorY + 0.72;
      if (!mr) {
        const dune = (x, z) => (noise3(x * 0.05, 0, z * 0.05, 11) - 0.5) * 2.4 + (noise3(x * 0.22, 1, z * 0.22, 12) - 0.5) * 0.35;
        const ground = k.terrain({
          size: 56,
          res: 56,
          palette: "sand",
          edgeDip: 0.8,
          seed: k.seed + 7,
          height: (x, z) => {
            const e = 1e-3;
            if (x > tx0 + e && x < tx1 - e && z > tz0 + e && z < tz1 - e) return -3;
            const d = Math.hypot(x, z + 2.5);
            const t = Math.min(1, Math.max(0, (d - 9) / 7));
            return dune(x, z) * t * t * (3 - 2 * t);
          }
        });
        if (ground) tint(ground.geometry, () => SAND_TINT);
        k.floor(tx1 - tx0, tz1 - tz0, [(tx0 + tx1) / 2, (tz0 + tz1) / 2], { y: floorY });
        const fw = tx1 - tx0, fd = tz1 - tz0, T = 0.3;
        k.geo(vbox(fw, 0.05, fd, 8806462), "vc.matte", { p: [(tx0 + tx1) / 2, floorY - 0.02, (tz0 + tz1) / 2] });
        trenchWall(k, (tx0 + tx1) / 2, tz0 + T / 2, fw, true, D, T, 1);
        trenchWall(k, (tx0 + tx1) / 2, tz1 - T / 2, fw, true, D, T, 2);
        trenchWall(k, tx0 + T / 2, (tz0 + tz1) / 2, fd - 2 * T, false, D, T, 3);
        trenchWall(k, tx1 - T / 2, (tz0 + tz1) / 2, fd - 2 * T, false, D, T, 4);
        for (let i = 0; i < 3; i++) {
          const top = floorY + D / 3 * (i + 1);
          const z = tz1 - T - 0.2 - (2 - i) * 0.32;
          k.geo(rbox(0.7, 0.04, 0.32, 0.01), "wood.raw", { p: [tx1 - T - 0.4, top - 0.02, z] });
          k.geo(vbox(0.7, top - floorY - 0.04, 0.32, STRATA[3]), "vc.matte", { p: [tx1 - T - 0.4, floorY + (top - floorY - 0.04) / 2, z] });
        }
        k.spot("entry", [tx1 - T - 0.4, floorY, tz1 - T - 1.2]);
        const hgt = pedTop - floorY;
        const bands = [0.14, 0.2, 0.2, hgt - 0.54];
        let y = pedTop;
        bands.forEach((h, i) => {
          k.geo(vbox(pedW + i % 2 * 0.03, h, pedD + i % 2 * 0.03, STRATA[Math.min(4, i + 1)], 0.02), "vc.matte", { p: [pedCx, y - h / 2, pedCz] });
          y -= h;
        });
        k.geo(vbox(pedW - 0.06, 0.02, pedD - 0.06, 14862486), "vc.matte", { p: [pedCx, pedTop + 5e-3, pedCz] });
      } else {
        const h = pedTop;
        k.geo(vbox(pedW, 0.14, pedD, 14467214), "vc.matte", { p: [pedCx, h - 0.07, pedCz] });
        for (const e of [-1, 1]) {
          k.geo(rbox(pedW + 0.08, 0.2, 0.04, 6e-3), "wood.mid", { p: [pedCx, h - 0.06, pedCz + e * (pedD + 0.04) / 2] });
          k.geo(rbox(0.04, 0.2, pedD, 6e-3), "wood.mid", { p: [pedCx + e * (pedW + 0.04) / 2, h - 0.06, pedCz] });
          for (const f of [-1, 1]) k.geo(rbox(0.06, h - 0.16, 0.06, 8e-3), "wood.mid", { p: [pedCx + e * (pedW / 2 - 0.05), (h - 0.16) / 2, pedCz + f * (pedD / 2 - 0.05)] });
        }
      }
      k.spot("work", [pedCx, pedTop + 0.02, pedCz + pedD * 0.15]);
      const cell = mr ? pedW / 4 : 1;
      const gx0 = mr ? pedCx - pedW / 2 : tx0, gx1 = mr ? pedCx + pedW / 2 : tx1;
      const gz0 = mr ? pedCz - pedD / 2 : tz0, gz1 = mr ? pedCz + pedD / 2 : tz1;
      const gy = mr ? pedTop + 0.06 : 0.16;
      const stringMat = colorMat(15220764, "matte");
      const cells = [];
      for (let z = gz1 - cell / 2; z > gz0; z -= cell)
        for (let x = gx0 + cell / 2; x < gx1; x += cell) {
          const onPed = Math.abs(x - pedCx) < pedW / 2 && Math.abs(z - pedCz) < pedD / 2;
          cells.push([x, mr || onPed ? pedTop + 0.02 : floorY, z]);
        }
      k.spotList("cells", cells);
      const nX = Math.round((gx1 - gx0) / cell), nZ = Math.round((gz1 - gz0) / cell);
      const lenX = gx1 - gx0, lenZ = gz1 - gz0, sw = 6e-3;
      for (let i = 0; i <= nX; i++) k.geo(new BoxGeometry(sw, sw, lenZ), stringMat, { p: [gx0 + i * cell, gy, (gz0 + gz1) / 2] });
      for (let j = 0; j <= nZ; j++) k.geo(new BoxGeometry(lenX, sw, sw), stringMat, { p: [(gx0 + gx1) / 2, gy, gz0 + j * cell] });
      const pegs = [];
      for (let i = 0; i <= nX; i++) for (const z of [gz0, gz1]) pegs.push([gx0 + i * cell, 0, z]);
      for (let j = 1; j < nZ; j++) for (const x of [gx0, gx1]) pegs.push([x, 0, gz0 + j * cell]);
      const pegBase = mr ? pedTop - 0.02 : -0.1;
      const pegH = gy + 0.05 - pegBase;
      for (const p of pegs) {
        k.geo(rbox(0.03, pegH, 0.03, 4e-3), "wood.raw", { p: [p[0], pegBase + pegH / 2, p[2]] });
        k.geo(rbox(0.034, 0.04, 0.034, 4e-3), stringMat, { p: [p[0], pegBase + pegH - 0.02, p[2]] });
      }
      if (!mr) for (let i = 0; i < nX; i++) k.geo(rbox(0.12, 0.08, 0.01, 3e-3), "paint.white", { p: [gx0 + (i + 0.5) * cell, 0.06, gz1 + 0.1], r: [-0.5, 0, 0] });
      const finds = [];
      const fossil = (variant, x, z, ry, sink = 0.04, s = 1) => {
        k.asset("fossilBone", { p: [pedCx + x, pedTop - sink, pedCz + z], ry, s }, { variant });
        finds.push([pedCx + x, pedTop + 0.02, pedCz + z]);
      };
      const fossilSet = (variant, list) => {
        k.instances("fossilBone", list.map(([x, z, ry, sink]) => ({ p: [pedCx + x, pedTop - sink, pedCz + z], ry })), { variant });
        for (const [x, z] of list) finds.push([pedCx + x, pedTop + 0.02, pedCz + z]);
      };
      const dug = (x, z, w, d, c = 11896666) => k.geo(vbox(w, 0.012, d, c, 4e-3), "vc.matte", { p: [pedCx + x, pedTop + 0.014, pedCz + z] });
      if (!mr) {
        dug(-0.5, 0.25, 0.94, 0.94);
        dug(0.5, -0.5, 0.94, 0.94, 11041356);
        dug(0.5, 0.45, 0.94, 0.5);
        fossil("skull", -0.75, 0.25, 0.9, 0.06);
        fossilSet("vertebra", [[-0.35, 0.05, 1.4, 0.05], [-0.12, -0.03, 1.6, 0.05], [0.12, -0.05, 1.6, 0.05]]);
        fossilSet("rib", [[-0.22, 0.36, 0.3, 0.04], [0.02, 0.4, 0.18, 0.04]]);
        fossil("femur", 0.65, -0.45, 0.5, 0.06);
        fossil("claw", 0.55, 0.55, 2, 0.02);
        fossil("tooth", -0.3, 0.62, 0.4, 0.01);
        for (let i = 0; i < 18; i++) {
          const x = pedCx + (noise3(i, 0, 0, 21) - 0.5) * (pedW - 0.2);
          const z = pedCz + (noise3(i, 1, 0, 22) - 0.5) * (pedD - 0.2);
          const r = 0.015 + noise3(i, 2, 0, 23) * 0.03;
          k.geo(blob([r, r * 0.6, r], { seed: i, detail: 0, amp: 0.3 }), colorMat(i % 2 ? 12098168 : 8018496, "matte"), { p: [x, pedTop + 0.02, z] });
        }
      } else {
        dug(-0.2, 0.05, 0.6, 0.38);
        fossil("skull", -0.3, 0.05, 0.9, 0.05);
        fossil("vertebra", 0.12, 0, 1.5, 0.04);
        fossil("femur", 0.4, -0.12, 0.5, 0.06, 0.6);
        fossil("tooth", 0.05, 0.25, 0.4, 0.01);
      }
      k.spotList("finds", finds);
      for (let i = 0; i < 5; i++) k.geo(new BoxGeometry(0.1, 0.012, 0.025), i % 2 ? "paint.white" : "paint.dark", { p: [pedCx + pedW / 2 - 0.6 + i * 0.1, pedTop + 0.022, pedCz + pedD / 2 - 0.08] });
      k.geo(new CylinderGeometry(0, 0.035, 0.012, 3).rotateY(Math.PI / 6), "paint.dark", { p: [pedCx + pedW / 2 - 0.08, pedTop + 0.022, pedCz + pedD / 2 - 0.12] });
      k.asset("dustBrush", { p: [pedCx + (mr ? 0.45 : 0.35), pedTop + 0.02, pedCz + pedD / 2 - 0.15], ry: 1.3, rx: -Math.PI / 2 }, { variant: "soft" });
      const player = mr ? [pedCx, 0, pedCz + pedD / 2 + 0.65] : [0, 0, 0.4];
      const tableP = mr ? [-1.35, 0, -0.55] : [-1.3, 0, -0.45];
      const tableRy = mr ? 1.2 : 0.55;
      const tt = toolTable(k, tableP, tableRy, mr ? 0.9 : 1.3, 0.62, 0.76);
      const tAtT = frame([tableP[0], tt, tableP[2]], tableRy);
      const trayP = tAtT(-0.2, 0, 0.02);
      tray(k, trayP, 0.5, 0.3, tableRy);
      const tr = frame(trayP, tableRy);
      k.asset("spade", { p: tr(-0.14, 0.03, 0), ry: tableRy + 1.5, rx: -Math.PI / 2 }, { variant: "trowel" });
      k.asset("dustBrush", { p: tr(0, 0.03, 0.05), ry: tableRy + 1.7, rx: -Math.PI / 2 }, { variant: "soft" });
      k.asset("rockHammer", { p: tr(0.12, 0.03, -0.05), ry: tableRy + 1.4, rx: -Math.PI / 2 }, { variant: "pick" });
      k.asset("magnifier", { p: tr(0.17, 0.03, 0.08), ry: tableRy + 0.3, rx: -Math.PI / 2 }, { variant: "hand" });
      k.spot("tools", [trayP[0], trayP[1] + 0.04, trayP[2]]);
      k.spot("table", tAtT(0.25, 0, 0));
      if (!mr) {
        k.asset("recipeBook", { p: tAtT(0.32, 0, 0.1), ry: tableRy + 0.2 }, { variant: "journal" });
        k.asset("artifact", { p: tAtT(0.2, 0, -0.17), ry: 0.4 }, { variant: "potShard" });
        k.asset("artifact", { p: tAtT(0.45, 0, -0.12), ry: 1.2 }, { variant: "arrowhead" });
        k.asset("flashlight", { p: tAtT(0.55, 0, 0.12) }, { variant: "lantern" });
        k.asset("bucket", { p: frame(tableP, tableRy)(0.35, 0, 0.05) }, { variant: "steel", state: { fill: 0 } });
      }
      const sieveP = mr ? [1.35, 0, -0.55] : [1.35, 0, -0.5];
      const sieveRy = mr ? -1.2 : -0.6;
      const sh = 0.8;
      sieveStand(k, sieveP, sieveRy, sh);
      k.asset("digSieve", { p: [sieveP[0], sh, sieveP[2]], ry: sieveRy }, { state: { loaded: 1 } });
      k.spot("sieve", [sieveP[0], sh + 0.05, sieveP[2]]);
      if (mr) {
        const st = [0.95, 0, -1.25];
        k.geo(rbox(0.7, 0.72, 0.36, 0.01), "wood.mid", { p: [st[0], 0.36, st[2]] });
        k.geo(rbox(0.74, 0.03, 0.4, 8e-3), "wood.light", { p: [st[0], 0.735, st[2]] });
        k.asset("dinoSkeleton", { p: [st[0], 0.75, st[2]], ry: -Math.PI / 2, s: 0.075 }, { variant: "triceratops" });
        k.spot("player", player, Math.PI);
        k.spot("customer", [pedCx - 0.2, 0, pedCz - pedD / 2 - 0.8], 0);
        k.spotList("queue", [[-1.3, 0, -1.6], [-1.7, 0, -1.2], [-2, 0, -0.8]]);
        k.spot("ui", [pedCx - 0.85, 1.4, pedCz + 0.2]);
        k.spot("tent", [st[0], 0, st[2] + 0.45]);
        k.spot("skeleton", [st[0], 0.95, st[2]]);
        k.spot("plinth", [st[0], 0, st[2] + 0.45]);
        k.spot("entry", player);
        k.spot("spoil", [sieveP[0], 0, sieveP[2] + 0.5]);
        k.hemi(16774368, 9071176, 1);
        k.sun(16770752, 1.7, [0.6, 0.7, 0.5], { span: 3 });
        return;
      }
      k.spot("player", player, Math.PI);
      k.spot("customer", [-1.2, 0, tz0 - 0.55], 0);
      k.spot("ui", [-1.6, 1.5, -1.8]);
      const flagMat = colorMat(16738842, "satin", true);
      for (const [x, z] of [[-2.3, -1.6], [-2.1, -4.3], [1.9, -4.5], [-1.6, -4.1], [2.1, -1.9], [4.7, -2.2], [5.9, -4.6]]) {
        const y = x > tx1 || x < tx0 ? 0 : floorY;
        k.geo(rod([x, y, z], [x, y + 0.45, z], 3e-3, 3e-3, 3), "metal.steel");
        k.geo(new BoxGeometry(0.1, 0.07, 3e-3), flagMat, { p: [x + 0.05, y + 0.41, z] });
      }
      const restP = [-5, 0, -2.6];
      k.asset("table", { p: restP, ry: 0.15 }, { variant: "picnic" });
      sunShade(k, [restP[0] + 0.1, 0, restP[2] - 0.1], 3, 2.6, 0.15);
      k.asset("chair", { p: [restP[0] + 0.1, 0, restP[2] + 0.75], ry: Math.PI + 0.3 }, { variant: "folding" });
      k.asset("spade", { p: [restP[0] + 1.3, 0, restP[2] + 0.4], ry: 0.4 }, { variant: "shovel" });
      dirtMound(k, [5, 0, -3], 1, 0.55, 3);
      dirtMound(k, [6.1, 0, -3.9], 1.3, 0.7, 5);
      dirtMound(k, [6.4, 0, -2.3], 0.7, 0.4, 8);
      k.spot("spoil", [5, 0, -3]);
      wheelbarrow(k, [3.8, 0, -2.6], -0.9);
      const tentP = [2.4, 0, -9.6];
      const tentRy = Math.atan2(player[0] - tentP[0], player[2] - tentP[2]);
      k.asset("tent", { p: tentP, ry: tentRy }, { variant: "museum" });
      const tAt = frame(tentP, tentRy);
      k.spot("tent", tAt(0, 0, 3.2));
      const dRy = tentRy + Math.PI / 2;
      const dino = k.asset("dinoSkeleton", { p: tAt(0, 0, 0.4), ry: dRy }, { variant: "triceratops" });
      let skelTop = tAt(0, 1.4, 0.4);
      if (dino) {
        dino.updateMatrixWorld(true);
        const b0 = new Box3().setFromObject(dino);
        const len = Math.max(b0.max.x - b0.min.x, b0.max.z - b0.min.z);
        dino.scale.setScalar(Math.min(0.5, 3.5 / len));
        dino.updateMatrixWorld(true);
        const b1 = new Box3().setFromObject(dino);
        const c = b1.getCenter(new Vector3());
        const want = tAt(0, 0, 0.4);
        dino.position.x += want[0] - c.x;
        dino.position.z += want[2] - c.z;
        dino.updateMatrixWorld(true);
        skelTop = [want[0], b1.max.y * 0.75, want[2]];
      }
      k.spot("skeleton", skelTop);
      k.spot("plinth", tAt(0.4, 0, 1.9));
      k.spotList("queue", [tAt(-0.9, 0, 3.8), tAt(-0.7, 0, 4.5), tAt(-1, 0, 5.2), tAt(-0.8, 0, 5.9)]);
      k.asset("barrel", { p: tAt(2.4, 0, 2.2) }, { variant: "drum" });
      const stack = (x, z, ry, n) => {
        for (let i = 0; i < n; i++) crate(k, [x + i % 2 * 0.03, i * 0.36, z], ry + i * 0.12);
      };
      stack(-0.4, -6.5, 0.1, 2);
      stack(-0.95, -6.45, -0.05, 1);
      stack(3.9, -5.3, 0.3, 2);
      stack(4.45, -5.4, 0.2, 1);
      stack(-2.15, -0.15, 0.4, 2);
      stack(-2.3, -0.75, 0.6, 1);
      tray(k, [-0.95, 0.36, -6.45], 0.5, 0.32, -0.05);
      tray(k, [4.45, 0.36, -5.4], 0.5, 0.32, 0.2);
      tray(k, [-2.3, 0.36, -0.75], 0.5, 0.32, 0.6);
      k.instances("fossilBone", [{ p: [-0.95, 0.37, -6.45], ry: 1.4 }, { p: [4.45, 0.37, -5.4], ry: 0.2 }, { p: [-2.3, 0.37, -0.75], ry: 2 }], { variant: "claw" });
      const fz0 = -5.9, fz1 = 1.6, fx0 = -6.8, fx1 = 7.6;
      ropeLine(k, [[fx1, 0, -4.6], [fx1, 0, fz0], [fx0, 0, fz0], [fx0, 0, fz1], [fx1, 0, fz1], [fx1, 0, -0.6]]);
      surveyTripod(k, [-3.6, 0, 0.9]);
      k.asset("signboard", { p: [6.4, 0, 0.8], ry: -0.7 }, { variant: "aFrame", params: { text: "DIG SITE" } });
      const rocks = [];
      for (let i = 0; i < k.n(12); i++) {
        const a = k.rnd() * Math.PI * 2;
        const r = 9 + k.rnd() * 16;
        const x = Math.cos(a) * r, z = Math.sin(a) * r - 2;
        rocks.push({ p: [x, k.surfaceAt(x, z) - 0.2, z], ry: k.rnd() * 6, s: 0.5 + k.rnd() * 1.4 });
      }
      for (let i = 0; i < k.n(40); i++) {
        const a = k.rnd() * Math.PI * 2;
        const r = 7.5 + k.rnd() * 18;
        const x = Math.cos(a) * r, z = Math.sin(a) * r - 2;
        const sr = 0.25 + k.rnd() * 0.3;
        k.geo(blob([sr, sr * 0.6, sr], { seed: i, amp: 0.3, detail: 1 }), i % 3 ? colorMat(10129496, "matte") : colorMat(7240266, "matte"), { p: [x, k.surfaceAt(x, z) + sr * 0.3, z] });
      }
      k.instances("rock", rocks, { variant: "boulder", color: 12618330 });
      k.sky(4884172, 16175776, 14264946, 140);
      mesaRing(k);
      k.backdrop("mountain", { p: [-18, -1, -48], ry: 0.2 }, { variant: "desert" });
      k.env({ sky: 7317212, horizon: 16044708, ground: 12094042, background: 15387808, fog: { color: 15783086, near: 70, far: 260 }, ibl: 0.4 });
      k.hemi(12375796, 9068608, 0.45);
      k.sun(16765594, 2.4, [0.75, 0.42, 0.25], { span: 11, target: [0.5, 0, -4.5] });
    }
  }
};
export {
  digSite
};
