/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, InstancedMesh, Object3D, Vector3 } from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { lathe, rbox } from "../core.js";
import { cyl, disc, ellipsoid, torus } from "../geo.js";
import { instanceObject, tileFloor } from "../kit-ctx.js";
import { colorMat, M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
const HINOKI = 15257503;
const CREAM = 15918792;
const INDIGO = 2043218;
const RED = 13119534;
const SALMON = 15759954;
const WALNUT = 5913638;
const INK = 1710618;
function prepCounter(k, c, w, d, h) {
  const [x, , z] = c;
  k.geo(rbox(w, 0.05, d, 0.012), HINOKI, { p: [x, h - 0.025, z] });
  k.geo(rbox(w - 0.06, h - 0.13, d - 0.08, 0.01), "wood.dark", { p: [x, (h - 0.13) / 2 + 0.08, z] });
  k.geo(rbox(w - 0.16, 0.08, d - 0.18, 5e-3), INK, { p: [x, 0.04, z] });
  k.geo(new BoxGeometry(w - 0.06, 0.02, 6e-3), "metal.brushed", { p: [x, h - 0.07, z - d / 2 + 0.038] });
  const n = Math.max(2, Math.round(w / 0.65));
  for (let i = 0; i < n; i++) {
    const px = x - w / 2 + w / n * (i + 0.5);
    k.geo(rbox(w / n - 0.08, h - 0.32, 0.012, 4e-3), WALNUT, { p: [px, (h - 0.32) / 2 + 0.17, z - d / 2 + 0.035] });
  }
}
function netaCase(k, c, len) {
  const [x, y, z] = c;
  k.geo(rbox(len, 0.05, 0.3, 0.01), "metal.brushed", { p: [x, y + 0.025, z] });
  k.geo(new BoxGeometry(len - 0.04, 0.012, 0.26), "ceramic.white", { p: [x, y + 0.056, z] });
  const fish = [SALMON, RED, CREAM, SALMON, RED];
  const nSlab = Math.floor((len - 0.06) / 0.12);
  for (let i = 0; i < nSlab; i++) {
    k.geo(rbox(0.095, 0.035, 0.13, 8e-3), fish[i % fish.length], { p: [x - len / 2 + 0.09 + i * 0.12, y + 0.078, z + (i % 2 ? 0.025 : -0.015)], r: [0, i % 3 * 0.12 - 0.12, 0] });
    k.geo(new BoxGeometry(6e-3, 0.03, 0.1), "foliage.leaf", { p: [x - len / 2 + 0.145 + i * 0.12, y + 0.075, z], r: [0, 0, 0.5] });
  }
  k.geo(new BoxGeometry(len, 0.2, 4e-3), "glass.clear", { p: [x, y + 0.15, z - 0.13], r: [-0.35, 0, 0] });
  k.geo(new BoxGeometry(len, 4e-3, 0.2), "glass.clear", { p: [x, y + 0.245, z + 0] });
  for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.012, 0.24, 0.3), "metal.chrome", { p: [x + sx * len / 2, y + 0.13, z] });
}
function noren(k, c, w, h, panels, look, crest, ry = 0, gap = 0.025) {
  const [x, y, z] = c;
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  const at = (u, v, n) => [x + u * cs + n * sn, y + v, z - u * sn + n * cs];
  const pw = w / panels;
  k.geo(new CylinderGeometry(0.018, 0.018, w + 0.2, 8), "wood.dark", { p: at(0, 0.02, 0), r: [0, ry, Math.PI / 2] });
  for (let i = 0; i < panels; i++) {
    const u = -w / 2 + pw * (i + 0.5);
    cloth(k.b.at({ p: at(u, 0, 5e-3), r: [0, ry, 0] }), { w: pw - gap, h, look, wave: 0.01, waves: 1.5, res: [6, 8], seed: i + 3 });
    if (crest === "panels") {
      const r = Math.min(0.07, (pw - gap) * 0.28, h * 0.24);
      for (const side of [1, -1]) {
        k.geo(new CircleGeometry(r, 18), CREAM, { p: at(u, -h * 0.45, side * 0.03), r: [0, ry + (side < 0 ? Math.PI : 0), 0] });
        k.geo(new CircleGeometry(r * 0.45, 14), RED, { p: at(u, -h * 0.45, side * 0.032), r: [0, ry + (side < 0 ? Math.PI : 0), 0] });
      }
    }
  }
  if (crest === "centre") {
    k.geo(new CircleGeometry(Math.min(0.17, h * 0.22), 24), CREAM, { p: at(0, -h * 0.4, 0.035), r: [0, ry, 0] });
    k.geo(new CircleGeometry(Math.min(0.1, h * 0.13), 24), RED, { p: at(0, -h * 0.4, 0.037), r: [0, ry, 0] });
  }
}
function chochin(k, p, r, h, glow, cord) {
  const [x, y, z] = p;
  k.geo(ellipsoid(r, h / 2, r, 14, 10), glow, { p: [x, y + h / 2, z] });
  for (const dy of [0, h - 0.035]) k.geo(cyl(r * 0.55, 0.04, 12), "lacquer.black", { p: [x, y + dy - 3e-3, z] });
  for (const f of [0.28, 0.72]) k.geo(cyl(r * 0.93, 0.012, 14), INK, { p: [x, y + h * f, z] });
  if (cord > 0) k.geo(new CylinderGeometry(4e-3, 4e-3, cord, 4), INK, { p: [x, y + h + cord / 2, z] });
}
function fishTank(k, x, z, len) {
  k.geo(rbox(0.6, 0.8, len + 0.1, 0.01), "wood.dark", { p: [x, 0.4, z] });
  k.geo(new BoxGeometry(0.5, 0.04, len), "stone.light", { p: [x, 0.82, z] });
  k.mesh("tankWater", new BoxGeometry(0.5, 0.92, len), colorMat(4171448, "glow"), { p: [x, 1.3, z] });
  k.geo(new BoxGeometry(0.54, 0.05, len + 0.04), "metal.dark", { p: [x, 1.785, z] });
  for (const sz of [-1, 1]) k.geo(new BoxGeometry(0.54, 1, 0.03), "metal.dark", { p: [x, 1.3, z + sz * (len + 0.02) / 2] });
  for (let i = 0; i < 7; i++) {
    const wz = z - len / 2 + 0.2 + i * (len - 0.4) / 6;
    k.geo(ellipsoid(0.12, 0.05, 0.16, 8, 5), "stone.light", { p: [x - 0.08, 0.86, wz + 0.1] });
    for (let j = 0; j < 3; j++) k.geo(new BoxGeometry(6e-3, 0.22 + (i + j) % 3 * 0.08, 0.025), "foliage.leaf", { p: [x - 0.2 + j * 0.05, 0.95 + (i + j) % 3 * 0.04, wz + j * 0.04], r: [(j - 1) * 0.2, 0, 0] });
  }
  for (let i = 0; i < k.n(12, 4); i++) {
    const fx = x - 0.26;
    const fy = 1.05 + k.range(0, 0.55);
    const fz = z + k.range(-len / 2 + 0.15, len / 2 - 0.15);
    const dir = k.chance(0.5) ? 1 : -1;
    k.geo(ellipsoid(0.012, 0.035, 0.11, 8, 6), INDIGO, { p: [fx, fy, fz] });
    k.geo(new BoxGeometry(4e-3, 0.06, 0.04), INDIGO, { p: [fx, fy, fz - dir * 0.12], r: [0.6, 0, 0] });
  }
  return [x - 0.3, 1.3, z];
}
function seatedGroup(k, seed, seats, expression) {
  if (!seats.length) return;
  let src;
  try {
    src = makeAsset("customer", { theme: k.theme, seed, state: { pose: "sit", expression } });
  } catch (error) {
    console.warn(`[kit ${k.id}] customer failed:`, error.message);
    return;
  }
  src.updateMatrixWorld(true);
  const s = anchorPosition(src, "seat", new Vector3());
  const dy = s ? s.y : 0.45;
  k.add(instanceObject(src, seats.map((q) => ({ p: [q.p[0], q.p[1] + 0.02 - dy, q.p[2]], ry: q.yaw })), "inst:customer"));
}
function shoji(k, c, w, h, ry, glow) {
  const [x, y0, z] = c;
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  const at = (u, v, n) => [x + u * cs + n * sn, y0 + v, z - u * sn + n * cs];
  k.bgGeo(new BoxGeometry(w, h, 0.02), glow, { p: at(0, h / 2, 0.01), r: [0, ry, 0] });
  const cols = Math.max(2, Math.round(w / 0.3));
  const rowsN = Math.max(3, Math.round(h / 0.32));
  for (let i = 0; i <= cols; i++) k.geo(new BoxGeometry(i % cols ? 0.022 : 0.06, h, 0.03), "wood.dark", { p: at(-w / 2 + w / cols * i, h / 2, 0.03), r: [0, ry, 0] });
  for (let j = 0; j <= rowsN; j++) k.geo(new BoxGeometry(w, j % rowsN ? 0.022 : 0.06, 0.03), "wood.dark", { p: at(0, h / rowsN * j, 0.03), r: [0, ry, 0] });
}
function loopFrame(x, z, ry) {
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  return { x, z, ry, at: (u, v) => [x + u * cs + v * sn, z - u * sn + v * cs] };
}
const BELT_R = 0.5;
const BELT_HALF = 1.05;
const BELT_Y = 0.906;
const BELT_LEN = 4 * BELT_HALF + 2 * Math.PI * BELT_R;
function beltAt(t) {
  let s = (t % 1 + 1) % 1 * BELT_LEN;
  const arc = Math.PI * BELT_R;
  if (s < arc) {
    const a = -Math.PI / 2 + s / BELT_R;
    return { u: BELT_HALF + BELT_R * Math.cos(a), v: BELT_R * Math.sin(a), yaw: Math.atan2(-Math.sin(a), Math.cos(a)) };
  }
  s -= arc;
  if (s < 2 * BELT_HALF) return { u: BELT_HALF - s, v: BELT_R, yaw: -Math.PI / 2 };
  s -= 2 * BELT_HALF;
  if (s < arc) {
    const a = Math.PI / 2 + s / BELT_R;
    return { u: -BELT_HALF + BELT_R * Math.cos(a), v: BELT_R * Math.sin(a), yaw: Math.atan2(-Math.sin(a), Math.cos(a)) };
  }
  s -= arc;
  return { u: -BELT_HALF + s, v: -BELT_R, yaw: Math.PI / 2 };
}
function beltPlates(k, loopObj, L, n) {
  if (loopObj) {
    for (let i = 0; i < 8; i++) loopObj.getObjectByName(`plate${i}`)?.removeFromParent();
  }
  const rims = [13119534, 3116906, 14721056, 2043218, 8011680];
  const tops = [15759954, 13117498, 15910987, 16181976, 15964778, 14169148];
  const isMaki = (i) => i % 4 === 3;
  const nMaki = Array.from({ length: n }, (_, i) => i).filter(isMaki).length;
  const nNig = n - nMaki;
  const prof = [[0, 0], [0.049, 0], [0.051, 0.01], [0.071, 0.012], [0.09, 0.024], [0.085, 0.028], [0.067, 0.02], [0, 0.017]];
  const im = (name, g, mat, count) => {
    const m = new InstancedMesh(tint(g, () => [1, 1, 1]), mat, Math.max(1, count));
    m.name = name;
    m.count = count;
    m.castShadow = true;
    m.receiveShadow = true;
    k.add(m);
    return m;
  };
  const body = im("beltPlate", lathe(prof, 20, 40), M("ceramic.white"), n);
  const rim = im("beltPlateRim", torus(0.083, 5e-3, 4, 22).rotateX(Math.PI / 2), colorMat(16777215, "gloss"), n);
  const rice = im("beltRice", ellipsoid(0.024, 0.016, 0.044, 10, 6), colorMat(16249574, "satin"), nNig * 2);
  const fish = im("beltNeta", ellipsoid(0.028, 8e-3, 0.05, 10, 6), colorMat(16777215, "gloss"), nNig * 2);
  const nori = im("beltNori", cyl(0.024, 0.04, 12), colorMat(INK, "satin"), nMaki * 3);
  const makiTop = im("beltMakiTop", disc(0.019, 12), colorMat(16249574, "satin"), nMaki * 3);
  const fill = im("beltMakiFill", disc(8e-3, 8), colorMat(16777215, "satin"), nMaki * 3);
  const col = new Color();
  for (let i = 0, a = 0, b = 0; i < n; i++) {
    rim.setColorAt(i, col.setHex(rims[i % rims.length]));
    if (isMaki(i)) {
      for (let j = 0; j < 3; j++) fill.setColorAt(b++, col.setHex(j === 1 ? 7319098 : tops[(i + j) % tops.length]));
    } else {
      for (let j = 0; j < 2; j++) fish.setColorAt(a++, col.setHex(tops[(i * 2 + j) % tops.length]));
    }
  }
  const o = new Object3D();
  const set = (m, idx, u, v, y, yaw, du, dv) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const [x, z] = L.at(u + du * c + dv * s, v - du * s + dv * c);
    o.position.set(x, y, z);
    o.rotation.set(0, yaw + L.ry, 0);
    o.updateMatrix();
    m.setMatrixAt(idx, o.matrix);
  };
  const all = [body, rim, rice, fish, nori, makiTop, fill];
  const belt = loopObj?.getObjectByName("belt");
  const update = (phase) => {
    for (let i = 0, a = 0, b = 0; i < n; i++) {
      const q = beltAt(i / n + phase);
      set(body, i, q.u, q.v, BELT_Y, q.yaw, 0, 0);
      set(rim, i, q.u, q.v, BELT_Y + 0.025, q.yaw, 0, 0);
      if (isMaki(i)) {
        for (const [dx, dz] of [[-0.028, -0.02], [0.028, -0.02], [0, 0.03]]) {
          set(nori, b, q.u, q.v, BELT_Y + 0.017, q.yaw, dx, dz);
          set(makiTop, b, q.u, q.v, BELT_Y + 0.0575, q.yaw, dx, dz);
          set(fill, b++, q.u, q.v, BELT_Y + 0.058, q.yaw, dx, dz);
        }
      } else {
        for (const dx of [-0.03, 0.03]) {
          set(rice, a, q.u, q.v, BELT_Y + 0.03, q.yaw, dx, 0);
          set(fish, a++, q.u, q.v, BELT_Y + 0.045, q.yaw, dx, 0);
        }
      }
    }
    for (const m of all) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
    const mat = belt?.material;
    if (mat?.map && belt) mat.map.offset.y = -((phase % 1 + 1) % 1) * (belt.userData.beltRepeats ?? 1);
  };
  return update;
}
const SAKE_PROFILE = [[0, 0], [0.04, 0], [0.045, 0.02], [0.045, 0.16], [0.03, 0.2], [0.014, 0.24], [0.014, 0.28], [0.018, 0.29], [0, 0.29]];
const sushiBar = {
  sushiBar: {
    desc: "Kaiten sushi bar: hinoki prep counter with cutting board, salmon and tuna blocks, rice tub and neta case at the head of a conveyor loop with plates going round, bar stools with seated customers, indigo noren over a shoji entrance, red and white chochin lanterns, live-fish tank, wooden menu plaques",
    tags: ["sushi", "japanese", "restaurant", "kaiten", "conveyor", "chef", "nigiri", "fish", "rice", "izakaya", "counter", "indoor"],
    theme: "cozyWood",
    size: [8, 8],
    spots: {
      player: "chef standing behind the prep counter at the head of the loop",
      work: "cutting board on the hinoki prep counter (0.94 m)",
      customer: "seated customer at the loop nearest the chef (feet; seat top is seats[0])",
      queue: "guests waiting inside the entrance by the noren",
      ui: "in front of the menu wall on the left, eye height",
      belt: "conveyor belt point nearest the chef (drop finished plates here)",
      beltPath: "points along the conveyor loop on the belt surface (list, travel order)",
      seats: "stool seat points around the loop (list)",
      riceTub: "rice in the hangiri tub",
      fish: "fish block on the cutting board",
      plate: "serving geta for finished sushi",
      door: "entrance under the noren",
      tank: "live-fish tank front"
    },
    build(k) {
      const { w, d } = k;
      const H = 2.9;
      const back = -d / 2;
      const front = d / 2;
      const mr = k.mr;
      const CD = 0.8;
      const counterZ = mr ? 0.95 : 1.65;
      const loopZ = mr ? counterZ - CD / 2 - 0.08 - 0.75 : counterZ - CD / 2 - 0.1 - 1.8;
      const L = loopFrame(0, loopZ, mr ? 0 : Math.PI / 2);
      const topY = 0.9;
      const glows = {
        paper: colorMat(16771e3, "glow"),
        lanternWhite: colorMat(16773328, "glow"),
        lanternRed: colorMat(14698030, "glow")
      };
      k.shell({
        h: H,
        wall: 15391938,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 0.6, colors: [5591114, 4933185, 6117201, 4670013], grout: 2762532, gap: 6e-3, seed: k.seed }),
        ceiling: 3811870,
        skirting: "wood.dark",
        wainscot: { look: WALNUT, h: 1 }
      });
      prepCounter(k, [0, 0, counterZ], 2.6, CD, topY);
      if (!mr) k.solid([2.6, topY, CD], [0, topY / 2, counterZ]);
      const workZ = counterZ + 0.1;
      k.asset("cuttingBoard", { p: [0, topY, workZ] }, { variant: "wood" });
      const boardTop = topY + 0.04;
      k.spot("work", [0, boardTop, workZ]);
      k.asset("sushi", { p: [-0.05, boardTop, workZ - 0.02], ry: 0.2 }, { variant: "salmon" });
      k.spot("fish", [-0.05, boardTop + 0.03, workZ - 0.02]);
      k.asset("kitchenKnife", { p: [0.1, boardTop + 0.012, workZ + 0.09], rx: Math.PI / 2, ry: Math.PI / 2 + 0.1 }, { variant: "yanagiba" });
      k.asset("sushi", { p: [-0.82, topY, workZ + 0.05] }, { variant: "riceTub" });
      k.spot("riceTub", [-0.82, topY + 0.07, workZ + 0.05]);
      k.asset("sushi", { p: [-0.42, topY, workZ - 0.22], ry: -0.3 }, { variant: "tuna" });
      k.asset("sushi", { p: [0.45, topY, workZ + 0.04], ry: 0.05 }, { variant: "bambooMat" });
      k.asset("plate", { p: [0.86, topY, workZ], ry: 0.15 }, { variant: "geta" });
      k.spot("plate", [0.86, topY + 0.03, workZ]);
      const nig = [-0.08, 0, 0.08].map((dx, i) => ({ p: [0.86 + dx, topY + 0.03, workZ + dx * 0.15], ry: 0.15 + i * 0.05 }));
      k.instances("sushi", nig, { variant: "nigiri" });
      k.asset("sushi", { p: [0.95, topY + 0.03, workZ + 0.07] }, { variant: "makiSlices" });
      netaCase(k, [-0.75, topY, counterZ - CD / 2 + 0.17], 1);
      k.spot("player", [0, 0, counterZ + CD / 2 + 0.5], Math.PI);
      const loop = k.asset("conveyorBelt", { p: [L.x, 0, L.z], ry: L.ry }, { variant: "sushi", state: { scroll: 0.3 } });
      if (!mr) k.solid([1.5, 0.95, 3.6], [0, 0.475, loopZ]);
      const beltPts = [];
      if (loop) {
        loop.updateMatrixWorld(true);
        for (let i = 0; i < 12; i++) {
          const p = anchorPosition(loop, `path${i}`, new Vector3());
          if (p) beltPts.push([p.x, p.y, p.z]);
        }
      }
      if (!beltPts.length) beltPts.push([L.at(1.5, 0)[0], 0.95, L.at(1.5, 0)[1]]);
      k.spotList("beltPath", beltPts);
      k.spot("belt", beltPts.reduce((a, b) => b[2] > a[2] ? b : a));
      const movePlates = beltPlates(k, loop, L, mr ? 12 : k.n(14, 10));
      movePlates(0.3);
      k.animate((t) => movePlates(0.3 + t * 0.07 / BELT_LEN));
      const islandY = 0.935;
      for (const u of [-0.8, 0.05, 0.85]) {
        const at = (dv, du = 0, dy = 0) => {
          const [x, z] = L.at(u + du, dv);
          return [x, islandY + dy, z];
        };
        k.geo(cyl(0.017, 0.055, 10, 0.014), INK, { p: at(-0.11) });
        k.geo(cyl(9e-3, 0.02, 8), RED, { p: at(-0.11, 0, 0.055) });
        k.geo(cyl(0.026, 0.04, 12, 0.03), "ceramic.white", { p: at(0, 0.03) });
        k.geo(new CircleGeometry(0.024, 12), 15774880, { p: at(0, 0.03, 0.041), r: [-Math.PI / 2, 0, 0] });
        k.geo(rbox(0.05, 0.045, 0.13, 6e-3), HINOKI, { p: at(0.12, 0, 0.0225), r: [0, L.ry + Math.PI / 2, 0] });
      }
      const stoolPl = [];
      const seatPts = [];
      const seatYaw = [];
      if (mr) {
        for (const u of [-0.55, 0.55]) {
          const [x, z] = L.at(u, -1.18);
          stoolPl.push({ p: [x, 0, z], ry: k.range(0, 6) });
          seatPts.push([x, 0.75, z]);
          seatYaw.push(0);
        }
      } else {
        const side = 1.18;
        for (const sx of [1, -1]) {
          for (const z of [loopZ + 1, loopZ + 0.1, loopZ - 0.8]) {
            stoolPl.push({ p: [sx * side, 0, z], ry: k.range(0, 6) });
            seatPts.push([sx * side, 0.75, z]);
            seatYaw.push(sx > 0 ? -Math.PI / 2 : Math.PI / 2);
          }
        }
        stoolPl.push({ p: [0, 0, loopZ - 1.8 - 0.42], ry: 1 });
        seatPts.push([0, 0.75, loopZ - 1.8 - 0.42]);
        seatYaw.push(0);
      }
      k.instances("stool", stoolPl, { variant: "bar" });
      k.spotList("seats", seatPts);
      const seat = (i) => ({ p: seatPts[i], yaw: seatYaw[i] });
      if (mr) {
        seatedGroup(k, k.seed * 17 + 3, [seat(0)], "happy");
        seatedGroup(k, k.seed * 17 + 8, [seat(1)], "thinking");
      } else {
        const rich = k.density > 0.5;
        seatedGroup(k, k.seed * 17 + 3, [seat(0), ...rich ? [seat(5)] : []], "happy");
        seatedGroup(k, k.seed * 17 + 8, [seat(4), ...rich ? [seat(6)] : []], "thinking");
        if (rich) seatedGroup(k, k.seed * 17 + 12, [seat(2), seat(3)], "happy");
      }
      k.spot("customer", [seatPts[0][0], 0, seatPts[0][2]], seatYaw[0]);
      const plateCols = [RED, INDIGO, SALMON];
      seatPts.forEach((p, i) => {
        const fx = Math.sin(seatYaw[i]);
        const fz = Math.cos(seatYaw[i]);
        const cx = p[0] + fx * 0.5;
        const cz = p[2] + fz * 0.5;
        const tx = cx - fz * 0.14;
        const tz = cz + fx * 0.14;
        k.geo(cyl(0.032, 0.085, 12, 0.037), "ceramic.celadon", { p: [tx, 0.92, tz] });
        k.geo(new CircleGeometry(0.033, 12), "liquid.tea", { p: [tx, 0.995, tz], r: [-Math.PI / 2, 0, 0] });
        if (k.chance(0.75)) {
          const n = 1 + i % 4;
          for (let j = 0; j < n; j++) k.geo(cyl(0.06, 0.018, 18, 0.085), j % 2 ? "ceramic.white" : plateCols[(i + j) % 3], { p: [cx + fz * 0.16, 0.92 + j * 0.02, cz - fx * 0.16] });
        }
      });
      if (mr) {
        k.spot("ui", [-1, 1.45, counterZ - 0.2]);
        k.spot("door", [2.3, 0, loopZ - 0.6]);
        k.spot("tank", [-2.3, 1.2, loopZ]);
        k.spotList("queue", [[2.2, 0, loopZ - 1.2], [2.7, 0, loopZ - 1.5]]);
        k.env({ ibl: 0.7 });
        k.hemi(16774372, 9073504, 1);
        k.sun(16773340, 1.7, [0.4, 1, 0.6], { span: 3.5 });
        k.lamp([0, 1.9, counterZ - 0.5], 16764810, 3, 4);
        return;
      }
      const bz = front - 0.33;
      k.geo(rbox(3.2, 0.05, 0.6, 0.01), "metal.brushed", { p: [0, 0.875, bz] });
      k.geo(rbox(3.14, 0.82, 0.56, 0.01), "wood.dark", { p: [0, 0.43, bz] });
      k.solid([3.2, 0.9, 0.6], [0, 0.45, bz]);
      for (const y of [1.35, 1.75]) k.geo(rbox(3, 0.035, 0.26, 5e-3), HINOKI, { p: [0, y, front - 0.14] });
      const sake = lathe(SAKE_PROFILE, 12, 40);
      for (let i = 0; i < 9; i++) {
        const bx = -1.35 + i * 0.32 + k.range(-0.04, 0.04);
        k.geo(sake.clone(), i % 3 === 1 ? "ceramic.white" : i % 3 ? INDIGO : "ceramic.dark", { p: [bx, 1.7675, front - 0.14] });
        k.geo(cyl(0.046, 0.07, 12), i % 4 === 1 ? RED : CREAM, { p: [bx, 1.84, front - 0.14] });
      }
      for (let i = 0; i < 10; i++) {
        const bx = -1.4 + i * 0.3;
        for (let j = 0; j < 2; j++) k.geo(cyl(0.05, 0.05, 14, 0.065), i % 3 ? "ceramic.dark" : "ceramic.white", { p: [bx, 1.3675 + j * 0.045, front - 0.14] });
      }
      for (let i = 0; i < 4; i++) k.geo(rbox(0.3, 0.025, 0.16, 6e-3), HINOKI, { p: [0.8, 0.9125 + i * 0.03, bz + 0.05], r: [0, 0.05 * i, 0] });
      const sdz = front - 1.15;
      const sdx = w / 2 - 0.02;
      k.geo(new BoxGeometry(0.03, 2, 0.86), WALNUT, { p: [sdx, 1, sdz] });
      for (let i = 0; i < 4; i++) k.geo(new BoxGeometry(0.012, 0.02, 0.72), "wood.dark", { p: [sdx - 0.02, 0.35 + i * 0.4, sdz] });
      for (const sz of [-1, 1]) k.geo(rbox(0.08, 2.12, 0.09, 8e-3), "wood.dark", { p: [sdx - 0.03, 1.06, sdz + sz * 0.47] });
      k.geo(rbox(0.09, 0.09, 1.06, 8e-3), "wood.dark", { p: [sdx - 0.035, 2.12, sdz] });
      noren(k, [sdx - 0.1, 2, sdz], 0.9, 0.95, 2, INDIGO, "panels", -Math.PI / 2, 0.03);
      const eaveZ = counterZ - CD / 2 - 0.05;
      const eaveY = 2.57;
      k.geo(rbox(3.2, 0.14, 0.14, 0.01), "wood.dark", { p: [0, eaveY, eaveZ] });
      for (const sx of [-1, 1]) k.geo(rbox(0.12, H - eaveY, 0.12, 0.01), "wood.dark", { p: [sx * 1.5, eaveY + (H - eaveY) / 2, eaveZ] });
      noren(k, [0, eaveY - 0.07, eaveZ + 0.08], 2.8, 0.22, 7, INDIGO, "panels", 0, 0.1);
      for (const sx of [-1, 1]) chochin(k, [sx * 1.5, 1.9, eaveZ + 0.02], 0.13, 0.38, glows.lanternRed, eaveY - 0.07 - 1.9 - 0.38);
      for (let i = 0; i < 4; i++) chochin(k, [0, 2.22, loopZ + 1.35 - i * 0.9], 0.14, 0.4, i % 2 ? glows.lanternRed : glows.lanternWhite, H - 2.62);
      const doorW = 1.5;
      shoji(k, [0, 0, back], doorW, 2.15, 0, glows.paper);
      for (const sx of [-1, 1]) k.geo(rbox(0.14, 2.35, 0.14, 0.01), "wood.dark", { p: [sx * (doorW / 2 + 0.07), 1.175, back + 0.07] });
      k.geo(rbox(doorW + 0.5, 0.16, 0.16, 0.01), "wood.dark", { p: [0, 2.33, back + 0.08] });
      noren(k, [0, 2.22, back + 0.2], doorW + 0.1, 0.85, 3, INDIGO, "centre");
      k.spot("door", [0, 0, back + 0.6]);
      for (const sx of [-1, 1]) chochin(k, [sx * 1.2, 1.8, back + 0.25], 0.17, 0.48, glows.lanternRed, 0.4);
      for (const sx of [-1, 1]) shoji(k, [sx * 2.55, 1, back], 1.5, 1.2, 0, glows.paper);
      k.geo(rbox(1.5, 0.05, 0.38, 0.01), HINOKI, { p: [-2.55, 0.44, back + 0.3] });
      for (const dx of [-0.6, 0.6]) k.geo(rbox(0.06, 0.42, 0.32, 5e-3), "wood.dark", { p: [-2.55 + dx, 0.21, back + 0.3] });
      const queue = [[-1, 0, back + 0.9], [-1.55, 0, back + 0.85], [-2.15, 0, back + 0.8]];
      k.spotList("queue", queue);
      if (k.density > 0.9) k.asset("customer", { p: queue[1], ry: k.yawTo(queue[1], [0, 0, loopZ]) }, { seed: k.seed * 31 + 5, state: { pose: "idle", expression: "impatient" } });
      const lx = -w / 2 + 0.02;
      const menuZ = loopZ;
      k.geo(rbox(0.04, 0.05, 3.6, 5e-3), "wood.dark", { p: [lx + 0.02, 2.35, menuZ] });
      for (let i = 0; i < 14; i++) {
        const z = menuZ - 1.62 + i * 0.25;
        const red = i % 4 === 2;
        k.geo(rbox(0.02, 0.42, 0.18, 4e-3), red ? RED : CREAM, { p: [lx + 0.03, 2.1, z] });
        for (let j = 0; j < 4; j++) k.geo(new BoxGeometry(4e-3, 0.035, j === 3 ? 0.05 : 0.08), red ? CREAM : INK, { p: [lx + 0.042, 2.24 - j * 0.075, z] });
      }
      k.spot("ui", [-w / 2 + 1.3, 1.65, menuZ]);
      k.geo(rbox(0.03, 0.62, 0.92, 6e-3), "wood.dark", { p: [lx + 0.01, 1.45, menuZ] });
      k.geo(new BoxGeometry(0.01, 0.54, 0.84), CREAM, { p: [lx + 0.03, 1.45, menuZ] });
      for (let i = 0; i < 5; i++) k.geo(new BoxGeometry(8e-3, 0.05 + i * 0.012, 0.8 - i * 0.08), INDIGO, { p: [lx + 0.037 + i * 1e-3, 1.24 + i * 0.07, menuZ + i * 0.05], r: [0.25 - i * 0.1, 0, 0] });
      k.geo(new CircleGeometry(0.06, 16), RED, { p: [lx + 0.045, 1.6, menuZ - 0.28], r: [0, Math.PI / 2, 0] });
      const tankX = w / 2 - 0.32;
      const tankLen = 2.8;
      k.spot("tank", fishTank(k, tankX, loopZ, tankLen));
      k.solid([0.6, 1.8, tankLen + 0.1], [tankX, 0.9, loopZ]);
      for (let i = 0; i < 31; i++) k.geo(new BoxGeometry(0.03, 0.8, 0.03), "wood.dark", { p: [w / 2 - 0.03, 2.38, loopZ - 1.5 + i * 0.1] });
      const rmz0 = loopZ + tankLen / 2 + 0.25;
      const rmz1 = sdz - 0.65;
      const nPl = Math.max(3, Math.floor((rmz1 - rmz0) / 0.24));
      k.geo(rbox(0.04, 0.05, rmz1 - rmz0 + 0.1, 5e-3), "wood.dark", { p: [w / 2 - 0.04, 2, (rmz0 + rmz1) / 2] });
      for (let i = 0; i < nPl; i++) {
        const z = rmz0 + 0.1 + i * ((rmz1 - rmz0 - 0.2) / (nPl - 1));
        const red = i % 3 === 1;
        k.geo(rbox(0.02, 0.42, 0.18, 4e-3), red ? RED : CREAM, { p: [w / 2 - 0.05, 1.75, z] });
        for (let j = 0; j < 4; j++) k.geo(new BoxGeometry(4e-3, 0.035, j === 3 ? 0.05 : 0.08), red ? CREAM : INK, { p: [w / 2 - 0.062, 1.89 - j * 0.075, z] });
      }
      k.geo(rbox(0.03, 0.9, 0.5, 6e-3), "wood.dark", { p: [w / 2 - 0.02, 1.6, back + 1.05] });
      k.geo(new BoxGeometry(0.01, 0.8, 0.42), CREAM, { p: [w / 2 - 0.04, 1.6, back + 1.05] });
      for (let i = 0; i < 4; i++) k.geo(new BoxGeometry(8e-3, 0.04 + i * 0.01, 0.38 - i * 0.06), INDIGO, { p: [w / 2 - 0.047, 1.32 + i * 0.08, back + 1.05 + i * 0.02], r: [0.3 - i * 0.12, 0, 0] });
      k.geo(new CircleGeometry(0.05, 16), RED, { p: [w / 2 - 0.048, 1.85, back + 1.12], r: [0, -Math.PI / 2, 0] });
      k.instances("housePlant", [{ p: [w / 2 - 0.38, 0, back + 0.4] }, { p: [-w / 2 + 0.38, 0, back + 0.4] }], { variant: "snake" });
      const runZ = back + 0.85;
      k.geo(rbox(3.4, 8e-3, 0.8, 4e-3), INDIGO, { p: [-0.95, 4e-3, runZ] });
      for (const dz of [-0.33, 0.33]) k.geo(new BoxGeometry(3.3, 2e-3, 0.03), CREAM, { p: [-0.95, 9e-3, runZ + dz] });
      const barrel = (x, y, z) => {
        k.geo(cyl(0.24, 0.5, 18, 0.24), 15326400, { p: [x, y, z] });
        for (const f of [0.08, 0.42]) k.geo(cyl(0.245, 0.03, 18), WALNUT, { p: [x, y + 0.5 * f, z] });
        k.geo(new BoxGeometry(4e-3, 0.22, 0.2), RED, { p: [x + 0.242, y + 0.25, z] });
        k.geo(new CircleGeometry(0.06, 14), CREAM, { p: [x + 0.246, y + 0.27, z], r: [0, Math.PI / 2, 0] });
        k.geo(cyl(0.235, 0.01, 18), HINOKI, { p: [x, y + 0.5, z] });
      };
      const bx0 = -w / 2 + 0.35;
      barrel(bx0, 0, 1.25);
      barrel(bx0, 0, 1.75);
      barrel(bx0, 0.51, 1.5);
      k.solid([0.55, 1, 1.05], [bx0, 0.5, 1.5]);
      for (let x = -w / 2 + 0.5; x < w / 2; x += 1) k.bgGeo(rbox(0.12, 0.12, d, 0.01), "wood.dark", { p: [x, H - 0.06, 0] });
      k.env({ sky: 16769720, horizon: 15782568, ground: 4864040, background: 1971730, fog: null, ibl: 0.45 });
      k.hemi(16771276, 4863014, 0.55);
      k.sun(16770756, 1, [-0.4, 1, 0.5], { span: 5 });
      k.lamp([0, 2.1, counterZ - 0.1], 16764810, 4, 5, 1.6);
      k.lamp([0, 1.9, loopZ - 0.6], 16756848, 4, 6, 1.6);
      k.lamp([w / 2 - 0.9, 1.3, loopZ], 7329512, 2.5, 3.5, 1.8);
    }
  }
};
export {
  sushiBar
};
