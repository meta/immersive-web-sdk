/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { BoxGeometry, CylinderGeometry, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const P = {
  sneaker: { id: "sneaker", v: ["runner", "highTop"], step: 0.42, yaw: -PI / 2 + 0.35 },
  book: { id: "book", v: ["hardcover", "paperback"], step: 0.24 },
  toy: { id: "toy", v: ["teddyBear", "robot", "rocket"], step: 0.34 },
  hat: { id: "hat", v: ["fedora", "cap", "beanie"], step: 0.42 },
  headphones: { id: "headphones", v: ["overEar"], step: 0.3 },
  jewelry: { id: "jewelry", v: ["ring", "necklace", "watch"], step: 0.22 },
  plush: { id: "toy", v: ["teddyBear", "plush"], step: 0.34 },
  teddy: { id: "toy", v: ["teddyBear"], step: 0.34 }
};
const STOCK = {
  mixed: { name: "THE GOOD STORE", accent: 14705994, wall: 3104098, aisle: "GIFTS", fill: ["boxes", "spines", "folded"], heroes: [P.hat, P.sneaker, P.teddy, P.headphones], table: P.hat, tableFill: "folded", hero: P.sneaker, few: 0.7, tableN: 1 },
  sneakers: { name: "SOLE SUPPLY", accent: 16734774, wall: 2240831, aisle: "RUNNING", fill: ["shoeBoxes", "folded"], heroes: [P.sneaker], table: P.sneaker, tableFill: "shoeBoxes", hero: P.sneaker, few: 0.7 },
  books: { name: "PAGE & SPINE", accent: 11880250, wall: 3952442, aisle: "FICTION", fill: ["spines"], heroes: [P.book], table: P.book, tableFill: "spines", hero: P.book },
  toys: { name: "TOY BOX", accent: 15906352, wall: 3108784, aisle: "TOYS", fill: ["boxes", "spines"], heroes: [P.toy], table: P.toy, tableFill: "boxes", hero: P.toy, few: 0.9 },
  hats: { name: "HATS & CO", accent: 13144382, wall: 4667983, aisle: "HATS", fill: ["folded", "boxes"], heroes: [P.hat], table: P.hat, tableFill: "folded", hero: P.hat, few: 0.6 },
  jewelry: { name: "GILT & GEM", accent: 14201434, wall: 2763322, aisle: "GIFTS", fill: ["gifts"], heroes: [P.jewelry], table: P.jewelry, tableFill: "gifts", hero: P.jewelry, few: 0.85 },
  guitars: { name: "FRET & AMP", accent: 14708794, wall: 3811876, aisle: "STRINGS", fill: ["boxes", "spines"], heroes: [P.headphones], table: P.headphones, tableFill: "boxes", hero: P.headphones, few: 0.3 },
  records: { name: "GROOVE RECORDS", accent: 14830186, wall: 2829124, aisle: "VINYL", fill: ["sleeves", "spines"], heroes: [P.headphones], table: P.headphones, tableFill: "sleeves", hero: P.headphones, few: 0.35 },
  pets: { name: "PAWS & CLAWS", accent: 4173434, wall: 3103330, aisle: "PET FOOD", fill: ["cans", "boxes"], heroes: [P.plush], table: P.plush, tableFill: "cans", hero: P.plush, few: 0.45 }
};
const PAL_BOOK = [9187129, 3033722, 14856266, 4157007, 15722194, 2829099];
const PAL_PACK = [15986662, 3033722, 14856266, 9187129, 4157007];
const PAL_TEE = [15986662, 2829099, 7311280, 13214330, 9187129];
class Batch {
  constructor() {
    __publicField(this, "m", /* @__PURE__ */ new Map());
  }
  add(id, variant, pl) {
    const key = `${id}:${variant ?? ""}`;
    let e = this.m.get(key);
    if (!e) this.m.set(key, e = { id, variant, places: [] });
    e.places.push(pl);
  }
  flush(k) {
    for (const e of this.m.values()) k.instances(e.id, e.places, e.variant ? { variant: e.variant } : {});
    this.m.clear();
  }
}
function rot(c, ry, lx, lz) {
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  return [c[0] + lx * cs + lz * sn, c[2] - lx * sn + lz * cs];
}
function lineUp(k, bt, prod, c, ry, len, z, y, max = 99) {
  const n = Math.max(1, Math.min(Math.round(max), Math.floor((len - 0.04) / prod.step)));
  const step = Math.max(prod.step, Math.min(len / n, prod.step * 2.2));
  const x0 = -((n - 1) * step) / 2;
  const out = [];
  let vi = Math.floor(k.rnd() * 5);
  for (let i = 0; i < n; i++) {
    const [x, zz] = rot(c, ry, x0 + i * step, z);
    const v = prod.v ? prod.v[vi++ % prod.v.length] : void 0;
    bt.add(prod.id, v, { p: [x, y + (prod.dy ?? 0), zz], ry: ry + (prod.yaw ?? 0) + (k.rnd() - 0.5) * 0.15 });
    out.push([x, y, zz]);
  }
  return out;
}
function fillRow(k, kind, c, ry, len, z, y, maxH = 0.3, accent = 14705994) {
  const out = [];
  const put = (lx, lz, ly, g, col, rz = 0, dry = 0) => {
    const [x2, zz] = rot(c, ry, lx, lz);
    k.geo(g, col, { p: [x2, y + ly, zz], r: [0, ry + dry, rz] });
  };
  let x = -len / 2 + 0.03;
  const end = len / 2 - 0.03;
  while (x < end) {
    const startX = x;
    if (kind === "spines") {
      if (k.rnd() < 0.05) {
        x += 0.07;
        continue;
      }
      const bw = k.range(0.022, 0.05);
      const bh = Math.min(maxH - 0.02, k.range(0.17, 0.26));
      const bd = k.range(0.14, 0.19);
      put(x + bw / 2, z + 0.08 - bd / 2, bh / 2, new BoxGeometry(bw, bh, bd), k.pick(PAL_BOOK));
      x += bw + 2e-3;
    } else if (kind === "sleeves") {
      const tilt = (k.rnd() - 0.5) * 0.12;
      put(x + 4e-3, z, 0.155, new BoxGeometry(6e-3, 0.31, 0.31), k.pick([...PAL_BOOK, accent]), tilt);
      x += k.range(0.025, 0.045);
    } else if (kind === "boxes") {
      const bw = k.range(0.14, 0.26);
      const bh = Math.min(maxH - 0.03, k.range(0.12, 0.26));
      const col = k.pick([...PAL_PACK, accent]);
      for (const dz of [-0.11, 0.1]) put(x + bw / 2, z + dz, bh / 2, new BoxGeometry(bw - 0.01, bh, 0.19), col);
      x += bw + 0.02;
    } else if (kind === "shoeBoxes") {
      const n = Math.max(1, Math.min(3, Math.floor((maxH - 0.02) / 0.125)));
      const col = k.pick([accent, 15986662, 2830138, 7311280]);
      for (let i = 0; i < n; i++) {
        put(x + 0.17, z, 0.06 + i * 0.124, new BoxGeometry(0.33, 0.12, 0.21), col, 0, (k.rnd() - 0.5) * 0.08);
        put(x + 0.17, z + 0.106, 0.1 + i * 0.124, new BoxGeometry(0.33, 0.035, 4e-3), 15986662);
      }
      x += 0.36;
    } else if (kind === "folded") {
      const n = Math.max(2, Math.min(6, Math.floor((maxH - 0.02) / 0.035)));
      const col = k.pick([...PAL_TEE, accent]);
      for (let i = 0; i < n; i++) put(x + 0.15 + (k.rnd() - 0.5) * 0.015, z, 0.016 + i * 0.033, new BoxGeometry(0.28, 0.03, 0.24), col, 0, (k.rnd() - 0.5) * 0.06);
      x += 0.34;
    } else if (kind === "cans") {
      const col = k.pick([accent, 14856266, 9187129, 3033722]);
      for (let j = 0; j < 3 && x < end; j++) {
        for (const dz of [-0.07, 0.07]) put(x + 0.045, z + dz, 0.06, new CylinderGeometry(0.042, 0.042, 0.12, 7), col);
        x += 0.095;
      }
      x += 0.02;
    } else {
      const s = k.range(0.07, 0.11);
      const col = k.pick([15986662, 2829114, accent, 9187129]);
      put(x + s / 2, z, s / 2, new BoxGeometry(s, s, s), col, 0, k.rnd() * 0.5);
      put(x + s / 2, z, s / 2, new BoxGeometry(s + 4e-3, s + 4e-3, 0.012), 14263361, 0, k.rnd() * 0.5);
      x += s + 0.08;
    }
    if (!out.length && startX > -0.2) {
      const [mx, mz] = rot(c, ry, startX, z);
      out.push([mx, y, mz]);
    }
  }
  return out;
}
function wallShelf(k, c, ry, w, ys, look = "wood.light") {
  const top = ys[ys.length - 1] + 0.3;
  for (const s of [-1, 1]) {
    const [x, z] = rot(c, ry, s * (w / 2 - 0.02), 0.02);
    k.geo(rbox(0.035, top, 0.035, 6e-3), "metal.dark", { p: [x, top / 2, z], r: [0, ry, 0] });
  }
  for (const y of ys) {
    const [x, z] = rot(c, ry, 0, 0.17);
    k.geo(rbox(w, 0.03, 0.34, 6e-3), look, { p: [x, y - 0.015, z], r: [0, ry, 0] });
  }
}
function hangSign(k, p, ry, w, text, bg, ceiling) {
  const h = 0.3;
  for (const sx of [-w / 2 + 0.08, w / 2 - 0.08]) {
    const [x, z] = rot(p, ry, sx, 0);
    k.geo(new CylinderGeometry(5e-3, 5e-3, ceiling - p[1] - h / 2, 4), "metal.dark", { p: [x, (ceiling + p[1] + h / 2) / 2, z] });
  }
  const css = `#${bg.toString(16).padStart(6, "0")}`;
  labelPlate(k.b.at({ p, r: [0, ry, 0] }), { w, h, text, bg: css, fg: "#ffffff", plate: "paint.dark", t: 0.02 });
  const [bx, bz] = rot(p, ry, 0, -0.021);
  labelPlate(k.b.at({ p: [bx, p[1], bz], r: [0, ry + PI, 0] }), { w, h, text, bg: css, fg: "#ffffff", plate: false });
}
function pendant(k, x, z, ceiling, drop, shade) {
  const y = ceiling - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 4), "rubber.black", { p: [x, ceiling - drop / 2, z] });
  k.geo(lathe([[0.02, 0.16], [0.04, 0.15], [0.13, 0.03], [0.15, 0], [0.14, 0], [0.12, 0.025], [0.03, 0.14], [0, 0.15]], 16), colorMat(shade, "satin"), { p: [x, y - 0.16, z] });
  k.geo(new SphereGeometry(0.045, 8, 6), "glow.warm", { p: [x, y - 0.15, z] });
}
function topOf(obj, fallback, name = "top") {
  if (!obj) return fallback;
  obj.updateMatrixWorld(true);
  const a = anchorPosition(obj, name);
  return a ? a.y : fallback;
}
const shopFloor = {
  shopFloor: {
    desc: "Boutique shop floor: oak floor, accent wall, storefront glass with door and window display, aisle shelving with end cap, display tables and a turntable plinth, checkout counter with register and bags, queue stanchions, cheval mirror, trolley, hanging signs, pendant and strip lights; params.stock themes the goods (sneakers, books, toys, hats, jewelry, guitars, records, pets)",
    tags: ["shop", "store", "retail", "boutique", "checkout", "register", "aisle", "sneaker", "bookstore", "toy", "hat", "jewelry", "guitar", "record", "pet", "indoor"],
    theme: "brightRetail",
    size: [9, 8],
    params: {
      stock: "goods and fixtures: 'mixed' (default), 'sneakers', 'books', 'toys', 'hats', 'jewelry', 'guitars', 'records', 'pets'",
      name: "shop name on the sign over the counter (default per stock)"
    },
    spots: {
      player: "shopkeeper behind the checkout counter, facing the shop floor",
      work: "checkout counter top in front of the player (0.95 m)",
      register: "cash register screen on the counter",
      customer: "shopper at the counter, facing the player",
      queue: "checkout line along the stanchions, right of the customer",
      ui: "panel space above the counter, left of the work point",
      shelves: "product points on the shelving the player sees (surface points)",
      displays: "display table tops (surface points)",
      hero: "turntable plinth top for the featured product",
      mirror: "standing mirror glass (try-on point)",
      tryOn: "where a shopper stands to look into the mirror (feet)",
      cart: "shopping trolley by the door",
      door: "shop door (inside, feet)",
      browse: "shoppers browsing in the aisles / at the tables (feet)",
      sign: "shop name sign over the counter (behind the player)"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.2;
      const kind = String(k.param("stock", "mixed"));
      const stock = STOCK[kind] ?? STOCK.mixed;
      const shopName = String(k.param("name", stock.name));
      const bt = new Batch();
      const few = (stock.few ?? 1) * Math.min(1, k.density);
      const back = d / 2;
      const front = -d / 2;
      const L = -w / 2;
      const R = w / 2;
      if (k.mr) {
        const counter2 = k.asset("shopCounter", { p: [0, 0, 0], ry: PI }, { variant: "short", params: { length: 1.4 } });
        const ty2 = topOf(counter2, 0.95);
        k.asset("cashRegister", { p: [-0.35, ty2, 0.02], ry: 0.1 }, { variant: "tablet" });
        k.spot("register", [-0.35, ty2 + 0.3, 0.02]);
        k.spot("work", [0.2, ty2, 0]);
        for (let i = 0; i < 5; i++) k.geo(new BoxGeometry(0.3, 8e-3, 0.4), i % 2 ? 12884584 : 12094554, { p: [0.45, ty2 + 4e-3 + i * 8e-3, 0.05], r: [0, 0.15 + i * 0.03, 0] });
        k.geo(new BoxGeometry(0.24, 0.03, 0.18), stock.accent, { p: [0.15, ty2 + 0.015, 0.12], r: [0, -0.2, 0] });
        k.spot("player", [0, 0, 1], PI);
        k.spot("customer", [0, 0, -0.75], 0);
        k.spotList("queue", [[0.7, 0, -1.2], [1.2, 0, -1.6]]);
        k.spot("ui", [-0.9, 1.45, 0]);
        const hx = 1.4;
        const hz = -0.7;
        const dt = k.asset("displayTable", { p: [hx, 0, hz], ry: 0 }, { variant: "turntable", state: { spin: PI / 2 } });
        const hy = topOf(dt, 0.8);
        bt.add(stock.hero.id, stock.hero.v?.[0], { p: [hx, hy, hz], ry: -0.6 + (stock.hero.yaw ?? 0) });
        k.spot("hero", [hx, hy, hz]);
        k.spotList("displays", [[hx, hy, hz]]);
        k.spotList("shelves", [[0.2, ty2, 0]]);
        const mP = [-1.3, 0, -0.5];
        const mRy = PI / 2 + 0.6;
        const mirror2 = k.asset("shopMirror", { p: mP, ry: mRy }, { variant: "standing" });
        mirror2?.updateMatrixWorld(true);
        const mf2 = mirror2 ? anchorPosition(mirror2, "face") : null;
        k.spot("mirror", mf2 ? [mf2.x, mf2.y, mf2.z] : [mP[0], 1.1, mP[2]]);
        const [mtx, mtz] = rot(mP, mRy, 0, 0.95);
        k.spot("tryOn", [mtx, 0, mtz], mRy + PI);
        const cP = [2.3, 0, -0.35];
        k.asset("shoppingCart", { p: cP, ry: -PI / 2 - 0.5 });
        k.spot("cart", cP);
        k.spot("door", [0.4, 0, -2]);
        k.spotList("browse", [[hx - 0.1, 0, hz - 0.8]]);
        const sgX = -0.02;
        const sgZ = -0.2;
        k.geo(rbox(0.38, 0.02, 0.08, 4e-3), "wood.mid", { p: [sgX, ty2 + 0.01, sgZ] });
        const css = `#${stock.accent.toString(16).padStart(6, "0")}`;
        labelPlate(k.b.at({ p: [sgX, ty2 + 0.085, sgZ - 0.012], r: [0, PI, 0] }), { w: 0.36, h: 0.12, text: shopName, bg: css, fg: "#ffffff", plate: "paint.dark", t: 0.012 });
        labelPlate(k.b.at({ p: [sgX, ty2 + 0.085, sgZ + 1e-3] }), { w: 0.36, h: 0.12, text: shopName, bg: css, fg: "#ffffff", plate: false });
        k.spot("sign", [sgX, ty2 + 0.085, sgZ]);
        bt.flush(k);
        k.hemi(16774374, 8022618, 1);
        k.sun(16773340, 1.5, [0.4, 1, 0.5], { span: 3 });
        return;
      }
      k.shell({
        h: H,
        wall: 15656664,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [1.2, 0.16], colors: [13146728, 12290648, 13936760, 11829842], grout: 6965808, stagger: true, gap: 3e-3, seed: k.seed }),
        ceiling: 16184300,
        skirting: "paint.white"
      });
      k.bgGeo(new BoxGeometry(w, H, 0.02), stock.wall, { p: [0, H / 2, back - 0.012] });
      k.bgGeo(new BoxGeometry(0.02, 0.16, d - 0.1), stock.accent, { p: [L + 0.012, 2.55, 0] });
      k.bgGeo(new BoxGeometry(0.02, 0.16, d - 0.1), stock.accent, { p: [R - 0.012, 2.55, 0] });
      const glass = colorMat(14085370, "glow");
      const frameLook = "metal.dark";
      const doorX = 1.6;
      for (const [x0, x1] of [[L + 0.15, doorX - 0.62], [doorX + 0.62, R - 0.15]]) {
        const pw = x1 - x0;
        const cx = (x0 + x1) / 2;
        k.bgGeo(new BoxGeometry(pw, 2.2, 0.02), glass, { p: [cx, 1.45, front + 0.012] });
        k.geo(rbox(pw + 0.08, 0.08, 0.1, 0.01), frameLook, { p: [cx, 0.33, front + 0.05] });
        k.geo(rbox(pw + 0.08, 0.08, 0.1, 0.01), frameLook, { p: [cx, 2.57, front + 0.05] });
        const nm = Math.max(1, Math.round(pw / 1.3));
        for (let i = 0; i <= nm; i++) k.geo(rbox(0.07, 2.3, 0.1, 0.01), frameLook, { p: [x0 + pw * i / nm, 1.45, front + 0.05] });
      }
      k.bgGeo(new BoxGeometry(1.1, 2.2, 0.02), glass, { p: [doorX, 1.1, front + 0.012] });
      k.geo(rbox(1.24, 0.08, 0.1, 0.01), frameLook, { p: [doorX, 2.25, front + 0.05] });
      for (const s of [-1, 1]) k.geo(rbox(0.08, 2.25, 0.1, 0.01), frameLook, { p: [doorX + s * 0.58, 1.12, front + 0.05] });
      k.geo(rbox(0.05, 2.2, 0.06, 0.01), frameLook, { p: [doorX, 1.1, front + 0.05] });
      k.geo(new CylinderGeometry(0.015, 0.015, 0.9, 8), "metal.chrome", { p: [doorX, 1.05, front + 0.12], r: [0, 0, PI / 2] });
      k.bgGeo(new BoxGeometry(1.1, 0.5, 0.02), glass, { p: [doorX, 2.55, front + 0.012] });
      k.geo(rbox(1.3, 0.012, 0.8, 4e-3), "rubber.black", { p: [doorX, 6e-3, front + 0.5] });
      k.spot("door", [doorX, 0, front + 0.7]);
      labelPlate(k.b.at({ p: [doorX, 1.6, front + 0.09] }), { w: 0.44, h: 0.13, text: "OPEN", bg: "#1d1f26", fg: "#ff6a8a", plate: "paint.dark" });
      const wdX0 = L + 0.6;
      const wdX1 = doorX - 0.95;
      const wdC = (wdX0 + wdX1) / 2;
      k.geo(rbox(wdX1 - wdX0, 0.3, 0.7, 0.02), "wood.light", { p: [wdC, 0.15, front + 0.42] });
      k.geo(rbox(wdX1 - wdX0 + 0.02, 0.04, 0.72, 0.01), stock.accent, { p: [wdC, 0.3, front + 0.42] });
      for (const [i, x] of [wdC - 0.5, wdC + 0.6].entries()) {
        k.geo(rbox(0.36, 0.2 + i * 0.18, 0.36, 0.01), "paint.white", { p: [x, 0.42 + i * 0.09, front + 0.42] });
        const wp = stock.table;
        if (i === 0) {
          fillRow(k, stock.tableFill, [x, 0, front + 0.42], PI + 0.3, 0.34, 0, 0.52, 0.14, stock.accent);
          continue;
        }
        bt.add(wp.id, wp.v?.[i % (wp.v?.length ?? 1)], { p: [x, 0.52 + i * 0.18, front + 0.42], ry: PI + (wp.yaw ?? 0) + 0.4 });
      }
      if (kind === "mixed" || kind === "sneakers" || kind === "hats") k.asset("mannequin", { p: [wdX0 + 0.35, 0.32, front + 0.42], ry: PI + 0.5 }, { variant: "full" });
      else k.geo(rbox(0.36, 0.5, 0.36, 0.01), stock.accent, { p: [wdX0 + 0.35, 0.55, front + 0.42] });
      const shelfPts = [];
      const ys = [0.12, 0.5, 0.86, 1.22];
      let fi = 0;
      let hi = 0;
      const dressFace = (c, fy, W, heroRows, max = 3) => {
        for (let li = 0; li < 4; li++) {
          const clear = li < 3 ? ys[li + 1] - ys[li] - 0.04 : 0.32;
          if (heroRows.includes(li)) {
            const pts = lineUp(k, bt, stock.heroes[hi++ % stock.heroes.length], c, fy, W - 0.1, 0.24, ys[li] + 2e-3, Math.max(1, max * few));
            shelfPts.push(pts[Math.floor(pts.length / 2)]);
          } else fillRow(k, stock.fill[fi++ % stock.fill.length], c, fy, W - 0.1, 0.23, ys[li] + 2e-3, clear, stock.accent);
        }
      };
      const wallRun = [L + 0.27, 0, -1.25];
      k.asset("aisleShelf", { p: wallRun, ry: PI / 2 }, { variant: "single", params: { stocked: false, bays: 3, text: stock.aisle } });
      dressFace([wallRun[0] - 0.225, 0, wallRun[2]], PI / 2, 3.75, [3]);
      const gond = [-2.15, 0, -1.4];
      k.asset("aisleShelf", { p: gond, ry: PI / 2 }, { variant: "double", params: { stocked: false, bays: 2, text: "AISLE 1" } });
      dressFace(gond, PI / 2, 2.5, [2], 3);
      dressFace(gond, -PI / 2, 2.5, []);
      const ecZ = gond[2] + 1.25 + 0.27;
      k.asset("aisleShelf", { p: [gond[0], 0, ecZ], ry: 0 }, { variant: "endCap", params: { stocked: false, text: "SALE" } });
      dressFace([gond[0], 0, ecZ - 0.225], 0, 0.9, [2, 3], 2);
      const displays = [];
      const tables = [[[0.2, 0, -0.5], 0.1], [[2.5, 0, -1.75], -0.35]];
      for (const [p, ry] of tables) {
        const t = k.asset("displayTable", { p, ry }, { variant: "table" });
        const y = topOf(t, 0.76);
        lineUp(k, bt, stock.table, p, ry, 1.3, 0.13, y, Math.max(1, (stock.tableN ?? 3) * few));
        fillRow(k, stock.tableFill, p, ry, 1.25, -0.14, y, 0.22, stock.accent);
        if ((stock.tableN ?? 3) * few < 1.5) {
          for (const sx of [-0.45, 0.45]) {
            const [cx, cz] = rot(p, ry, sx, 0);
            fillRow(k, stock.tableFill, [cx, 0, cz], ry, 0.36, 0.13, y, 0.12, stock.accent);
          }
        }
        displays.push([p[0], y, p[2]]);
      }
      const rt = [2.2, 0, -0.3];
      k.geo(new CylinderGeometry(0.85, 0.85, 8e-3, 40), colorMat(15326406, "matte"), { p: [rt[0], 4e-3, rt[2]] });
      k.geo(new CylinderGeometry(0.72, 0.72, 0.01, 40), colorMat(stock.wall, "matte"), { p: [rt[0], 6e-3, rt[2]] });
      k.geo(new CylinderGeometry(0.62, 0.62, 0.012, 40), colorMat(15326406, "matte"), { p: [rt[0], 7e-3, rt[2]] });
      k.geo(new CylinderGeometry(0.24, 0.28, 0.03, 24), "metal.dark", { p: [rt[0], 0.025, rt[2]] });
      k.geo(new CylinderGeometry(0.035, 0.035, 0.68, 10), "metal.dark", { p: [rt[0], 0.38, rt[2]] });
      k.geo(new CylinderGeometry(0.42, 0.42, 0.035, 32), "wood.light", { p: [rt[0], 0.73, rt[2]] });
      k.geo(new CylinderGeometry(0.43, 0.43, 0.012, 32), stock.accent, { p: [rt[0], 0.716, rt[2]] });
      const rty = 0.748;
      fillRow(k, stock.tableFill, [rt[0], 0, rt[2]], 0.4, 0.36, -0.12, rty, 0.14, stock.accent);
      fillRow(k, "gifts", [rt[0], 0, rt[2]], 0.4, 0.4, 0.16, rty, 0.14, stock.accent);
      displays.push([rt[0], rty, rt[2]]);
      k.spotList("displays", displays);
      const heroP = [0.6, 0, -2.5];
      const tt = k.asset("displayTable", { p: heroP, ry: 0 }, { variant: "turntable", state: { spin: PI / 2 } });
      const heroY = topOf(tt, 0.8);
      bt.add(stock.hero.id, stock.hero.v?.[1] ?? stock.hero.v?.[0], { p: [heroP[0], heroY, heroP[2]], ry: 0.5 + (stock.hero.yaw ?? 0) });
      k.spot("hero", [heroP[0], heroY, heroP[2]]);
      const mirrorP = [R - 0.45, 0, 0.3];
      const mry = -PI / 2 + 0.3;
      const mirror = k.asset("shopMirror", { p: mirrorP, ry: mry, s: 1.2 }, { variant: "standing" });
      mirror?.updateMatrixWorld(true);
      const mf = mirror ? anchorPosition(mirror, "face") : null;
      k.spot("mirror", mf ? [mf.x, mf.y, mf.z] : [mirrorP[0] - 0.1, 1.1, mirrorP[2]]);
      const [tx, tz] = rot(mirrorP, mry, 0, 1.1);
      k.spot("tryOn", [tx, 0, tz], mry + PI);
      k.asset("bench", { p: [R - 0.45, 0, -0.85], ry: -PI / 2 }, { variant: "plain" });
      const fz0 = 1.2;
      const fz1 = 2.4;
      const fx = R - 1.1;
      for (const z of [fz0, fz1]) k.geo(rbox(1.1, 2.1, 0.05, 0.01), "paint.white", { p: [R - 0.55, 1.05, z] });
      k.geo(new CylinderGeometry(0.012, 0.012, fz1 - fz0, 8), "metal.brass", { p: [fx, 2.05, (fz0 + fz1) / 2], r: [PI / 2, 0, 0] });
      for (let i = 0; i < 12; i++) {
        const z = fz0 + 0.08 + i * ((fz1 - fz0 - 0.16) / 11);
        k.geo(new BoxGeometry(0.03, 1.85, 0.11), i % 2 ? stock.wall : 4876912, { p: [fx + i % 2 * 0.03, 1.08, z] });
      }
      labelPlate(k.b.at({ p: [fx - 0.01, 2.25, (fz0 + fz1) / 2], r: [0, -PI / 2, 0] }), { w: 0.6, h: 0.13, text: "FITTING", bg: "#f4f1ea", fg: "#1e1f24", plate: false });
      k.geo(rbox(0.04, 0.9, 0.7, 8e-3), "wood.dark", { p: [R - 0.03, 1.55, -0.85] });
      k.geo(new BoxGeometry(0.01, 0.8, 0.6), 16052198, { p: [R - 0.05, 1.55, -0.85] });
      k.geo(new BoxGeometry(0.01, 0.52, 0.38), stock.accent, { p: [R - 0.056, 1.6, -0.85] });
      k.geo(new BoxGeometry(0.01, 0.24, 0.18), stock.wall, { p: [R - 0.062, 1.66, -0.9] });
      const rwC = [R - 0.02, 0, -2.4];
      const rwYs = [0.45, 0.9, 1.35, 1.8];
      wallShelf(k, rwC, -PI / 2, 1.9, rwYs);
      for (const [i, y] of rwYs.entries()) {
        const pts = fillRow(k, stock.fill[(fi + i) % stock.fill.length], rwC, -PI / 2, 1.8, 0.16, y, 0.38, stock.accent);
        if (i === 1) shelfPts.push(...pts);
      }
      k.spotList("shelves", shelfPts);
      labelPlate(k.b.at({ p: [R - 0.03, 2.2, -2.4], r: [0, -PI / 2, 0] }), { w: 1.2, h: 0.24, text: kind === "mixed" ? "NEW SEASON" : stock.aisle, bg: "#f4f1ea", fg: "#1e1f24", plate: false });
      const fc = [R - 1.25, 0, front + 1.35];
      if (kind === "hats") k.asset("hatStand", { p: fc, ry: 0.3 });
      else if (kind === "guitars") {
        const gs = [];
        const gg = [];
        for (let i = 0; i < 3; i++) {
          gs.push({ p: [fc[0] - 0.6 + i * 0.6, 0, fc[2]], ry: PI });
          gg.push({ p: [fc[0] - 0.6 + i * 0.6, 0.3, fc[2] + 0.02], ry: PI });
        }
        k.instances("guitarStand", gs, { variant: "floor" });
        k.instances("guitar", gg, { variant: "electric" });
      } else if (kind === "records") {
        k.instances("recordCrate", [0, 1, 2].map((i) => ({ p: [fc[0] - 0.45 + i * 0.42, 0, fc[2]], ry: PI })));
        k.asset("turntable", { p: [0.75, 0.95, back - 1.75], ry: 0 }, { variant: "home" });
      } else if (kind === "pets") {
        k.asset("petPen", { p: fc });
        k.asset("dog", { p: [fc[0] - 0.1, 0, fc[2]], ry: 0.8 }, { variant: "puppy" });
      } else if (kind === "jewelry") k.asset("displayCase", { p: fc, ry: PI }, { variant: "vitrine" });
      else if (kind === "toys") k.asset("toy", { p: fc, ry: -0.6 }, { variant: "ball" });
      else {
        fillRow(k, "shoeBoxes", [R - 0.3, 0, -1.55], -PI / 2, 0.4, 0, 0, 0.5, stock.accent);
        for (const [i, h] of [0.25, 0.45, 0.65].entries()) {
          k.geo(rbox(0.4, h, 0.4, 0.01), i === 1 ? stock.accent : "paint.white", { p: [fc[0] - 0.45 + i * 0.45, h / 2, fc[2]] });
          if (i === 1) {
            fillRow(k, "folded", [fc[0], 0, fc[2]], PI, 0.36, 0, h, 0.12, stock.accent);
            continue;
          }
          const pr = stock.heroes[i % stock.heroes.length];
          bt.add(pr.id, pr.v?.[0], { p: [fc[0] - 0.45 + i * 0.45, h, fc[2]], ry: PI + 0.5 + (pr.yaw ?? 0) });
        }
      }
      const cartP = [doorX + 1.3, 0, front + 0.95];
      k.asset("shoppingCart", { p: cartP, ry: -0.6 });
      k.spot("cart", cartP);
      const counterZ = back - 2.1;
      const counter = k.asset("shopCounter", { p: [0, 0, counterZ], ry: PI }, { variant: "short", params: { length: 2.4 } });
      const ty = topOf(counter, 0.95);
      k.asset("cashRegister", { p: [-0.4, ty, counterZ + 0.05], ry: 0.12 }, { variant: "tablet" });
      k.spot("register", [-0.4, ty + 0.3, counterZ + 0.05]);
      k.asset("receiptPrinter", { p: [-0.8, ty, counterZ + 0.12], ry: 0.15 });
      for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.3, 8e-3, 0.4), i % 2 ? 12884584 : 12094554, { p: [0.85 + (k.rnd() - 0.5) * 0.02, ty + 4e-3 + i * 8e-3, counterZ + 0.02], r: [0, 0.15 + (k.rnd() - 0.5) * 0.08, 0] });
      k.geo(new BoxGeometry(0.24, 0.03, 0.18), stock.accent, { p: [0.5, ty + 0.015, counterZ + 0.08], r: [0, -0.2, 0] });
      k.geo(new CylinderGeometry(0.03, 0.03, 0.5, 10), 15986662, { p: [-0.1, ty + 0.03, counterZ - 0.2], r: [0, 0.2, PI / 2] });
      k.spot("work", [0.1, ty, counterZ - 0.1]);
      k.spot("player", [0.1, 0, counterZ + 1.45], PI);
      k.spot("customer", [0.1, 0, counterZ - 0.85], 0);
      k.spotList("queue", [[0.95, 0, counterZ - 1.2], [1.65, 0, counterZ - 1.25], [2.35, 0, counterZ - 1.3]]);
      for (const x of [0.6, 1.5, 2.4, 3.3]) {
        const z = counterZ - 0.75;
        k.geo(new CylinderGeometry(0.15, 0.17, 0.03, 14), "metal.chrome", { p: [x, 0.015, z] });
        k.geo(new CylinderGeometry(0.022, 0.022, 0.95, 8), "metal.chrome", { p: [x, 0.49, z] });
        k.geo(new CylinderGeometry(0.035, 0.035, 0.05, 10), "metal.chrome", { p: [x, 0.95, z] });
        if (x < 3) k.geo(new BoxGeometry(0.88, 0.05, 6e-3), stock.accent, { p: [x + 0.45, 0.9, z] });
      }
      k.spot("ui", [-1.5, 1.75, counterZ - 0.1]);
      k.asset("signboard", { p: [0, 2.2, back - 0.03], ry: PI }, { variant: "fascia", params: { text: shopName } });
      k.spot("sign", [0, 2.45, back - 0.1]);
      const bwYs = [0.4, 0.85, 1.3, 1.75];
      for (const x of [-2.3, 1.9]) {
        const c = [x, 0, back - 0.03];
        wallShelf(k, c, PI, 1.7, bwYs, "wood.mid");
        for (const [i, y] of bwYs.entries()) fillRow(k, stock.fill[(i + (x > 0 ? 1 : 0)) % stock.fill.length], c, PI, 1.6, 0.16, y, 0.38, stock.accent);
      }
      const sdx = 3.65;
      k.geo(rbox(0.92, 2.08, 0.05, 0.01), "wood.mid", { p: [sdx, 1.04, back - 0.04] });
      k.geo(rbox(1.06, 0.08, 0.08, 0.01), "paint.white", { p: [sdx, 2.12, back - 0.05] });
      for (const s of [-1, 1]) k.geo(rbox(0.07, 2.16, 0.08, 0.01), "paint.white", { p: [sdx + s * 0.5, 1.08, back - 0.05] });
      k.geo(new SphereGeometry(0.03, 8, 6), "metal.brass", { p: [sdx - 0.34, 1, back - 0.09] });
      labelPlate(k.b.at({ p: [sdx, 1.65, back - 0.07], r: [0, PI, 0] }), { w: 0.4, h: 0.1, text: "STAFF ONLY", bg: "#f4f1ea", fg: "#1e1f24", plate: false });
      const strip = colorMat(16774364, "glow");
      for (const x of [-3.3, -1, 1.4, 3.4]) {
        k.bgGeo(rbox(0.14, 0.05, 4.6, 0.01), "paint.white", { p: [x, H - 0.03, -1.2] });
        k.bgGeo(new BoxGeometry(0.1, 0.012, 4.5), strip, { p: [x, H - 0.06, -1.2] });
      }
      for (const x of [-0.8, 0.1, 1]) pendant(k, x, counterZ, H, 0.9, stock.accent);
      hangSign(k, [-3.3, 2.4, 0.1], 0, 1, stock.aisle, stock.accent, H);
      hangSign(k, [1.3, 2.4, -1.15], 0, 1.1, "NEW IN", stock.wall, H);
      k.spotList("browse", [[-3.3, 0, -1], [-1.25, 0, -1.6], [0.25, 0, -1.2], [1.45, 0, -0.35], [0.6, 0, -3.2]]);
      bt.flush(k);
      k.env({ sky: 16774888, horizon: 15853270, ground: 9071178, background: 2762274, fog: null, ibl: 0.55 });
      k.hemi(16774888, 6967872, 0.65);
      k.sun(16773596, 1.3, [0.35, 1, -0.7], { span: 6 });
      k.lamp([0.1, 2.2, counterZ], 16765600, 4, 5, 1.6);
      k.lamp([-2.6, 2.7, -1.3], 16773340, 6, 7, 1.5);
      k.lamp([1.5, 2.7, -1.6], 16773340, 6, 7, 1.5);
    }
  }
};
export {
  shopFloor
};
