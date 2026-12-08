/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, CatmullRomCurve3, Color, CylinderGeometry, PlaneGeometry, RingGeometry, Shape, ShapeGeometry, SphereGeometry, SpotLight, TubeGeometry, Vector3 } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { merge, paint, rbox, starShape, xf } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
function anchorOr(obj, name, fb) {
  if (!obj) return fb;
  obj.updateMatrixWorld(true);
  const a = anchorPosition(obj, name);
  return a ? [a.x, a.y, a.z] : fb;
}
function plinth(k, x, z, o = {}) {
  const h = o.h ?? 1;
  const w = o.w ?? 0.55;
  k.geo(rbox(w + 0.12, 0.08, w + 0.12, 0.012), "stone.dark", { p: [x, 0.04, z] });
  k.geo(rbox(w, h - 0.14, w, 0.01), "stone.marble", { p: [x, 0.08 + (h - 0.14) / 2, z] });
  k.geo(new BoxGeometry(w + 4e-3, 0.035, w + 4e-3), "metal.brass", { p: [x, h - 0.16, z] });
  k.geo(rbox(w + 0.08, 0.06, w + 0.08, 0.012), "stone.marble", { p: [x, h - 0.03, z] });
  if (o.cushion) k.geo(rbox(w - 0.1, 0.035, w - 0.1, 0.015), "fabric.velvet", { p: [x, h + 0.017, z] });
  return [x, h + (o.cushion ? 0.035 : 0), z];
}
function mural(k, c, ry, w, h) {
  const put = (g2, look, lp, lr) => k.bgGeo(xf(g2, { p: lp, r: lr }), look, { p: c, r: [0, ry, 0] });
  const g = new PlaneGeometry(w, h, 1, 8);
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const top = new Color(4157322);
  const mid = new Color(15247464);
  const low = new Color(15979162);
  const cc = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) + h / 2) / h;
    if (t > 0.45) cc.copy(mid).lerp(top, (t - 0.45) / 0.55);
    else cc.copy(low).lerp(mid, t / 0.45);
    col.set([cc.r, cc.g, cc.b], i * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  put(g, "vc.matte", [0, 0, 0.03]);
  const layer = (pts, color, dz) => {
    const s = new Shape();
    s.moveTo(-w / 2, -h / 2);
    for (const [px, py] of pts) s.lineTo(px * w - w / 2, py * h - h / 2);
    s.lineTo(w / 2, -h / 2);
    s.closePath();
    put(new ShapeGeometry(s), colorMat(color, "matte"), [0, 0, 0.03 + dz]);
  };
  layer([[0, 0.42], [0.1, 0.5], [0.2, 0.44], [0.32, 0.56], [0.45, 0.47], [0.58, 0.52], [0.7, 0.43], [0.85, 0.55], [1, 0.46]], 10190726, 4e-3);
  layer([[0, 0.3], [0.55, 0.34], [0.66, 0.74], [0.7, 0.76], [0.74, 0.74], [0.86, 0.36], [1, 0.32]], 7296352, 8e-3);
  layer([[0, 0.26], [0.12, 0.3], [0.3, 0.22], [0.48, 0.28], [0.62, 0.2], [0.8, 0.27], [1, 0.22]], 4151878, 0.012);
  const u = h / 3.3;
  put(new CylinderGeometry(0.18 * u, 0.18 * u, 0.01, 12), "glow.hot", [0.2 * w, 0.26 * h, 0.04], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const r = (0.25 + i * 0.12) * u;
    put(new CylinderGeometry(r, r, 0.01, 14), colorMat(9075328, "matte"), [0.2 * w - i * 0.35 * u, 0.32 * h + i * 0.28 * u, 0.036], [Math.PI / 2, 0, 0]);
  }
  for (const fx of [-0.42, -0.3, 0.36, 0.45]) {
    const bx = fx * w;
    const by = -h / 2;
    put(new BoxGeometry(0.08 * u, 0.9 * u, 0.01), colorMat(2959906, "matte"), [bx, by + 0.45 * u, 0.046]);
    for (let j = 0; j < 5; j++) {
      const an = -1.2 + j * 0.6;
      put(new BoxGeometry(0.7 * u, 0.07 * u, 0.01), colorMat(2375726, "matte"), [bx + Math.sin(an) * 0.32 * u, by + (0.92 + Math.cos(an) * 0.12) * u, 0.048], [0, 0, -an * 0.8]);
    }
  }
  const f = 0.12;
  put(rbox(w + 2 * f, f, 0.06, 0.01), "metal.gold", [0, h / 2 + f / 2, 0.05]);
  put(rbox(w + 2 * f, f, 0.06, 0.01), "metal.gold", [0, -h / 2 - f / 2, 0.05]);
  put(rbox(f, h, 0.06, 0.01), "metal.gold", [-w / 2 - f / 2, 0, 0.05]);
  put(rbox(f, h, 0.06, 0.01), "metal.gold", [w / 2 + f / 2, 0, 0.05]);
}
function column(k, x, z, h) {
  k.geo(rbox(0.95, 0.16, 0.95, 0.02), "stone.light", { p: [x, 0.08, z] });
  k.geo(new CylinderGeometry(0.46, 0.48, 0.14, 20), "stone.marble", { p: [x, 0.23, z] });
  const sh = h - 0.62;
  k.geo(new CylinderGeometry(0.34, 0.39, sh, 20, 1, true), "stone.marble", { p: [x, 0.3 + sh / 2, z] });
  k.geo(new CylinderGeometry(0.37, 0.37, 0.05, 20), "metal.brass", { p: [x, 0.3 + sh, z] });
  k.geo(new CylinderGeometry(0.5, 0.36, 0.18, 20), "stone.marble", { p: [x, 0.3 + sh + 0.12, z] });
  k.geo(rbox(1, 0.14, 1, 0.015), "stone.light", { p: [x, h - 0.07, z] });
}
function ropeLine(k, xs, z, gaps = [], s = 1) {
  for (const x of xs) {
    k.geo(new CylinderGeometry(0.15 * s, 0.17 * s, 0.035 * s, 14), "rubber.black", { p: [x, 0.018 * s, z] });
    k.geo(new CylinderGeometry(0.022 * s, 0.026 * s, 0.92 * s, 8), "metal.brass", { p: [x, 0.49 * s, z] });
    k.geo(new SphereGeometry(0.045 * s, 10, 6), "metal.brass", { p: [x, 0.97 * s, z] });
  }
  for (let i = 0; i < xs.length - 1; i++) {
    if (gaps.includes(i)) continue;
    const a = new Vector3(xs[i], 0.9 * s, z);
    const b = new Vector3(xs[i + 1], 0.9 * s, z);
    const m = a.clone().lerp(b, 0.5);
    m.y -= 0.16 * s * Math.abs(xs[i + 1] - xs[i]) / 1.5;
    k.geo(new TubeGeometry(new CatmullRomCurve3([a, m, b]), 14, 0.018 * s, 6), "fabric.velvet");
  }
}
function fossilTable(k, x, z, ry) {
  const tf = { p: [x, 0, z], r: [0, ry, 0] };
  k.geo(xf(rbox(1.15, 0.72, 0.62, 0.02), { p: [0, 0.36, 0] }), "wood.dark", tf);
  k.geo(xf(new BoxGeometry(1.2, 0.04, 0.67), { p: [0, 0.74, 0] }), "metal.brass", tf);
  k.geo(xf(new BoxGeometry(1.06, 0.03, 0.54), { p: [0, 0.775, 0] }), colorMat(13218956, "matte"), tf);
  k.geo(xf(new BoxGeometry(1.1, 0.3, 0.58), { p: [0, 0.91, 0] }), "glass.clear", tf);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.geo(xf(new BoxGeometry(0.02, 0.3, 0.02), { p: [sx * 0.55, 0.91, sz * 0.29] }), "metal.brass", tf);
  k.geo(xf(new BoxGeometry(1.12, 0.015, 0.6), { p: [0, 1.065, 0] }), "metal.brass", tf);
  return [x, 0.79, z];
}
function spotLight(k, from, to, color, intensity, angle, o = {}) {
  const l = new SpotLight(color, intensity, o.dist ?? 12, angle, o.penumbra ?? 0.55, 1.4);
  l.name = "kit-spot";
  l.position.set(...from);
  l.target.position.set(...to);
  if (o.shadow) {
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.bias = -5e-4;
    l.shadow.normalBias = 0.03;
  }
  k.add(l);
  k.add(l.target);
  k._lights.push(l);
  return l;
}
function pictureLight(k, x, y, z, ry, len) {
  const dx = Math.sin(ry);
  const dz = Math.cos(ry);
  k.geo(new BoxGeometry(0.03, 0.03, 0.14), "metal.brass", { p: [x + dx * 0.07, y, z + dz * 0.07], r: [0, ry, 0] });
  k.geo(new CylinderGeometry(0.035, 0.035, len, 10), "metal.brass", { p: [x + dx * 0.15, y - 0.02, z + dz * 0.15], r: [0, ry, Math.PI / 2] });
  k.geo(new BoxGeometry(len * 0.9, 0.012, 0.03), "glow.warm", { p: [x + dx * 0.15, y - 0.055, z + dz * 0.15], r: [0, ry, 0] });
}
function tint(g, hex, z) {
  return paint(xf(g, { p: [0, 0, z] }), () => hex);
}
function painting(k, p, ry, pw, ph, scheme) {
  const parts = [];
  const bg = new PlaneGeometry(pw, ph, 1, 6);
  const skies = [[9418968, 15785134], [7315400, 14412014], [2827296, 4864556], [15327176, 15327176]][scheme];
  parts.push(paint(bg, (_x, y) => new Color(skies[1]).lerp(new Color(skies[0]), (y + ph / 2) / ph).getHex()));
  const blob = (pts, hex, z) => {
    const s = new Shape();
    s.moveTo(pts[0][0] * pw - pw / 2, pts[0][1] * ph - ph / 2);
    for (const [x, y] of pts.slice(1)) s.lineTo(x * pw - pw / 2, y * ph - ph / 2);
    s.closePath();
    parts.push(tint(new ShapeGeometry(s), hex, z));
  };
  const disc = (cx, cy, r, hex, z, sy = 1) => {
    const g = new CylinderGeometry(r, r, 2e-3, 18);
    xf(g, { r: [Math.PI / 2, 0, 0], s: [1, 1, sy] });
    parts.push(tint(xf(g, { p: [cx * pw - pw / 2, cy * ph - ph / 2, 0] }), hex, z));
  };
  if (scheme === 0) {
    disc(0.75, 0.72, ph * 0.08, 16773572, 2e-3);
    blob([[0, 0], [0, 0.45], [0.25, 0.58], [0.5, 0.46], [0.75, 0.6], [1, 0.48], [1, 0]], 8034922, 3e-3);
    blob([[0, 0], [0, 0.3], [0.35, 0.38], [0.7, 0.26], [1, 0.32], [1, 0]], 5206856, 4e-3);
    blob([[0.18, 0.3], [0.22, 0.62], [0.26, 0.3]], 3099184, 5e-3);
  } else if (scheme === 1) {
    blob([[0, 0], [0, 0.42], [1, 0.42], [1, 0]], 3104646, 3e-3);
    blob([[0, 0], [0, 0.2], [0.5, 0.25], [1, 0.18], [1, 0]], 2378090, 4e-3);
    blob([[0.42, 0.45], [0.62, 0.45], [0.58, 0.4], [0.46, 0.4]], 4861984, 5e-3);
    blob([[0.52, 0.46], [0.52, 0.72], [0.66, 0.48]], 15919832, 5e-3);
    disc(0.2, 0.75, ph * 0.06, 16639920, 2e-3);
  } else if (scheme === 2) {
    blob([[0.22, 0], [0.3, 0.38], [0.5, 0.46], [0.7, 0.38], [0.78, 0]], 2042430, 3e-3);
    disc(0.5, 0.62, pw * 0.15, 14858390, 4e-3, 1.3);
    blob([[0.33, 0.66], [0.4, 0.84], [0.6, 0.84], [0.67, 0.66], [0.6, 0.76], [0.4, 0.76]], 3810328, 5e-3);
    blob([[0.44, 0.38], [0.5, 0.3], [0.56, 0.38]], 15920866, 4e-3);
  } else {
    blob([[0.08, 0.1], [0.08, 0.62], [0.55, 0.62], [0.55, 0.1]], 12728878, 3e-3);
    blob([[0.6, 0.35], [0.6, 0.9], [0.92, 0.9], [0.92, 0.35]], 2772874, 3e-3);
    blob([[0.6, 0.1], [0.6, 0.28], [0.92, 0.28], [0.92, 0.1]], 15251514, 3e-3);
    blob([[0.08, 0.7], [0.08, 0.9], [0.55, 0.9], [0.55, 0.7]], 1973794, 3e-3);
  }
  const tf = { p, r: [0, ry, 0] };
  k.geo(merge(parts.map((g) => xf(g, { p: [0, 0, 0.03] })), true), "vc.matte", tf);
  const f = Math.min(pw, ph) * 0.09;
  const fr = [
    xf(rbox(pw + 2 * f, f, 0.06, 0.012), { p: [0, ph / 2 + f / 2, 0.03] }),
    xf(rbox(pw + 2 * f, f, 0.06, 0.012), { p: [0, -ph / 2 - f / 2, 0.03] }),
    xf(rbox(f, ph, 0.06, 0.012), { p: [-pw / 2 - f / 2, 0, 0.03] }),
    xf(rbox(f, ph, 0.06, 0.012), { p: [pw / 2 + f / 2, 0, 0.03] })
  ];
  k.geo(merge(fr, false), "metal.gold", tf);
}
function trackRail(k, z, y, x0, x1, n, tilt) {
  k.geo(new BoxGeometry(x1 - x0, 0.04, 0.05), "metal.dark", { p: [(x0 + x1) / 2, y, z] });
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) / n * (x1 - x0);
    k.geo(new BoxGeometry(0.03, 0.08, 0.03), "metal.dark", { p: [x, y - 0.06, z] });
    const tf = { p: [x, y - 0.17, z], r: [tilt, 0, (i - (n - 1) / 2) * 0.12] };
    k.geo(xf(new CylinderGeometry(0.06, 0.07, 0.2, 12), { p: [0, 0, 0] }), "rubber.black", tf);
    k.geo(xf(new CylinderGeometry(0.055, 0.055, 0.01, 12), { p: [0, -0.1, 0] }), "glow.warm", tf);
  }
}
function medallion(k, x, z, r) {
  const flat = { r: [-Math.PI / 2, 0, 0] };
  k.geo(xf(new RingGeometry(r * 0.78, r, 48), flat), colorMat(5129790, "gloss"), { p: [x, 0.0135, z] });
  k.geo(xf(new RingGeometry(r * 0.74, r * 0.78, 48), flat), "metal.brass", { p: [x, 0.0137, z] });
  k.geo(xf(new RingGeometry(r * 0.98, r * 1.02, 48), flat), "metal.brass", { p: [x, 0.0137, z] });
  k.geo(xf(new ShapeGeometry(starShape(r * 0.72, r * 0.2, 8)), flat), colorMat(8003114, "gloss"), { p: [x, 0.0136, z] });
  k.geo(xf(new ShapeGeometry(starShape(r * 0.42, r * 0.12, 4)), flat), "metal.gold", { p: [x, 0.0138, z] });
}
function lectern(k, x, z) {
  k.geo(rbox(0.7, 0.06, 0.5, 0.01), "wood.dark", { p: [x, 0.03, z] });
  k.geo(rbox(0.56, 1, 0.38, 0.015), "wood.mid", { p: [x, 0.56, z] });
  k.geo(new BoxGeometry(0.4, 0.5, 0.01), "wood.dark", { p: [x, 0.6, z + 0.195] });
  k.geo(new BoxGeometry(0.3, 0.12, 0.012), "metal.gold", { p: [x, 0.92, z + 0.2] });
  k.geo(rbox(0.66, 0.04, 0.46, 0.01), "wood.dark", { p: [x, 1.1, z - 0.02], r: [-0.25, 0, 0] });
  return [x, 1.14, z];
}
const museumHall = {
  museumHall: {
    desc: "Grand natural-history / art museum hall: polished marble floor with a red runner, classical colonnade, skylit coffered ceiling, a mounted T-rex skeleton behind velvet rope barriers against a deep claret back panel, a prehistoric mural, marble plinths with a bust, amphora and vases, glass vitrines and fossil tables, gilt paintings with picture lights on claret walls, plaques, benches and an auction lectern",
    tags: ["museum", "gallery", "exhibit", "dinosaur", "fossil", "skeleton", "art", "painting", "auction", "tour", "history", "plinth", "vitrine", "indoor"],
    theme: "venetian",
    size: [16, 18],
    params: { skeleton: "'tRex' (default) | 'triceratops' | 'stegosaurus' | 'none' (art gallery / auction: no skeleton)" },
    spots: {
      player: "on the red runner, 2 m behind the centre plinth, facing the skeleton",
      work: "centre display plinth top (velvet cushion, about 1.03 m): put the exhibit / auction lot here",
      customer: "visitor beside the centre plinth (feet)",
      queue: "visitors waiting along the runner (feet)",
      ui: "left of the centre plinth, eye height (clear of exhibits)",
      skeleton: "centre of the mounted skeleton (plinth top)",
      plaque: "skeleton plaque label point",
      exhibits: "plinth / vitrine tops around the hall (list, surface points)",
      paintings: "painting panel centres on the side walls (list)",
      plaques: "museum plaque labels next to exhibits (list)",
      benches: "bench seat points (list)",
      tour: "guided-tour stops on the floor, entrance to skeleton (list, feet)",
      podium: "auction / tour lectern reading desk (left of the rope gap, facing the room)",
      rope: "centre of the velvet rope line in front of the skeleton (feet)",
      entrance: "entrance doorway centre (feet, behind the player)"
    },
    build(k) {
      const { w, d } = k;
      const H = 5.6;
      const back = -d / 2;
      const front = d / 2;
      const variant = k.param("skeleton", "tRex");
      if (k.mr) {
        const top2 = plinth(k, 0, 0, { h: 0.9, w: 0.45, cushion: true });
        k.spot("work", top2);
        k.asset("infoSign", { p: [0.8, 0, 0.1], ry: -0.6 }, { variant: "museumPlaque", params: { text: "EXHIBIT", text2: "Place the artefact\non the cushion" } });
        ropeLine(k, [-0.8, 0.8], -0.7);
        k.geo(rbox(1.5, 0.5, 0.5, 0.015), "stone.dark", { p: [0, 0.25, -1.25] });
        k.geo(new BoxGeometry(1.52, 0.03, 0.52), "metal.brass", { p: [0, 0.515, -1.25] });
        if (variant !== "none") k.asset("dinoSkeleton", { p: [0, 0.53, -1.25], ry: Math.PI / 2, s: 0.11 }, { variant });
        else k.asset("brokenBust", { p: [0, 0.53, -1.25] }, { state: { assembled: 2 } });
        k.spot("player", [0, 0, 1], Math.PI);
        k.spot("customer", [0.9, 0, 0.5], -Math.PI / 2 + 0.4);
        k.spotList("queue", [[1.4, 0, 0.9], [1.8, 0, 1.3]]);
        k.spot("ui", [-0.7, 1.35, 0.3]);
        k.spot("skeleton", [0, 0.53, -1.25]);
        k.spot("plaque", [0.8, 1, 0.1]);
        k.spotList("exhibits", [top2, [0, 0.53, -1.25]]);
        k.spotList("paintings", [[0, 1.4, -1.6]]);
        k.spotList("plaques", [[0.8, 1, 0.1]]);
        k.spotList("benches", [[0, 0.45, 1.5]]);
        k.spotList("tour", [[0, 0, 1], [0.6, 0, 0.6]]);
        k.spot("podium", [-0.7, 1, 0]);
        k.spot("rope", [0, 0, -0.7]);
        k.spot("entrance", [0, 0, 1.8]);
        k.hemi(16774374, 6967360, 1);
        k.sun(16773340, 1.6, [0.3, 1, 0.5], { span: 2.5 });
        return;
      }
      k.shell({
        h: H,
        wall: 14997180,
        floor: "vc.gloss",
        floorGeo: tileFloor(w, d, { tile: 1, colors: [15525076, 14866628, 14076854, 15722972], grout: 10129020, gap: 4e-3, seed: k.seed }),
        ceiling: 15722196,
        skirting: "stone.dark",
        wainscot: { look: "stone.light", h: 0.9 }
      });
      for (const s of [-1, 1]) {
        k.bgGeo(new BoxGeometry(0.02, 2.9, d - 0.6), colorMat(7218224, "matte"), { p: [s * (w / 2 - 0.035), 2.35, 0] });
        k.bgGeo(new BoxGeometry(0.04, 0.08, d - 0.6), "metal.gold", { p: [s * (w / 2 - 0.05), 3.82, 0] });
      }
      k.bgGeo(new BoxGeometry(w - 4.6, 3.5, 0.02), colorMat(4856870, "matte"), { p: [0, 2.65, back + 0.035] });
      k.bgGeo(new BoxGeometry(w - 4.5, 0.08, 0.04), "metal.gold", { p: [0, 4.42, back + 0.05] });
      k.bgGeo(new BoxGeometry(w - 4.5, 0.05, 0.04), "metal.gold", { p: [0, 0.92, back + 0.05] });
      for (const s of [-1, 1]) k.geo(new BoxGeometry(0.3, 4e-3, d), colorMat(5984584, "gloss"), { p: [s * 4.6, 0.013, 0] });
      const plinthZ = 2.2;
      const r0 = plinthZ + 0.6;
      k.geo(new BoxGeometry(1.6, 0.012, front - r0), colorMat(8003114, "matte"), { p: [0, 0.018, (front + r0) / 2] });
      for (const s of [-1, 1]) k.geo(new BoxGeometry(0.06, 0.013, front - r0), "metal.gold", { p: [s * 0.77, 0.019, (front + r0) / 2] });
      const colX = w / 2 - 2.2;
      const colZ = [-7.6, -2.6, 2.4];
      const entY = 4.35;
      for (const s of [-1, 1]) for (const z of colZ) column(k, s * colX, z, entY);
      for (const z of colZ) for (const s of [-1, 1]) k.solid([0.9, 4.4, 0.9], [s * colX, 2.2, z]);
      for (const s of [-1, 1]) {
        k.bgGeo(rbox(1.2, 0.45, d, 0.02), "stone.light", { p: [s * colX, entY + 0.225, 0] });
        k.bgGeo(new BoxGeometry(1.3, 0.08, d), "stone.marble", { p: [s * colX, entY + 0.49, 0] });
      }
      for (const z of [-6, -3, 0, 3, 6]) k.bgGeo(new BoxGeometry(2 * colX, 0.35, 0.25), "stone.light", { p: [0, H - 0.17, z] });
      k.bgGeo(new BoxGeometry(6.2, 0.02, d - 3), colorMat(15266559, "glow"), { p: [0, H - 0.015, 0] });
      for (const x of [-3.1, 3.1]) k.bgGeo(new BoxGeometry(0.2, 0.3, d - 3), "stone.light", { p: [x, H - 0.15, 0] });
      for (const x of [-1.55, 0, 1.55]) k.bgGeo(new BoxGeometry(0.06, 0.08, d - 3), "metal.dark", { p: [x, H - 0.05, 0] });
      for (const s2 of [-1, 1]) k.bgGeo(rbox(0.3, 0.22, d, 0.03), "stone.marble", { p: [s2 * (w / 2 - 0.15), H - 0.11, 0] });
      k.bgGeo(rbox(w, 0.22, 0.3, 0.03), "stone.marble", { p: [0, H - 0.11, back + 0.15] });
      k.bgGeo(rbox(w, 0.22, 0.3, 0.03), "stone.marble", { p: [0, H - 0.11, front - 0.15] });
      trackRail(k, -3, H - 0.36, -3, 3, 5, 0.45);
      trackRail(k, 0, H - 0.36, -2.6, 2.6, 4, 0.1);
      trackRail(k, 3, H - 0.36, -1, 1, 2, 0.25);
      medallion(k, 0, 0, 1.3);
      const top = plinth(k, 0, plinthZ, { h: 1.05, w: 0.6, cushion: true });
      const player = [0, 0, 4.2];
      k.spot("work", top);
      k.spot("player", player, Math.PI);
      k.spot("customer", [-1, 0, plinthZ - 0.3], k.yawTo([-1, 0, plinthZ - 0.3], [0, 0, plinthZ + 1.25]));
      k.spotList("queue", [[1.6, 0, player[2]], [1.9, 0, player[2] + 0.8], [2.2, 0, player[2] + 1.6]]);
      k.spot("ui", [-1.25, 1.6, plinthZ - 0.2]);
      const signP = [0.95, 0, plinthZ + 0.1];
      k.asset("infoSign", { p: signP, ry: -0.52 }, { variant: "museumPlaque", params: { text: "Featured Exhibit", text2: "On loan from the\nnational collection" } });
      const plaques = [[signP[0], 1, signP[2]]];
      const skZ = -4.1;
      const skS = 0.78;
      let skel;
      if (variant !== "none") {
        skel = k.asset("dinoSkeleton", { p: [0, 0, skZ], ry: Math.PI / 2, s: skS }, { variant });
        k.solid([11.4 * skS, 1, 2.6 * skS], [0, 0.5, skZ]);
      } else {
        mural(k, [0, 2.65, back + 0.03], 0, 8.4, 3);
      }
      k.spot("skeleton", [0, 0.45 * skS, skZ]);
      k.spot("plaque", anchorOr(skel, "label", [0, 1, skZ + 1.6]));
      const ropeZ = -2.4;
      ropeLine(k, [-5, -3.5, -2, -0.9, 0.9, 2, 3.5, 5], ropeZ, [3]);
      k.spot("rope", [0, 0, ropeZ]);
      k.spot("podium", lectern(k, -1.55, ropeZ + 0.6));
      const exhibits = [top];
      const vases = [];
      const plinthPts = [[-3.6, 0.3], [3.6, 0.3], [-3.4, 5.6], [3.4, 5.6]];
      plinthPts.forEach(([x, z], i) => {
        const t = plinth(k, x, z, { h: 1.05, w: 0.5 });
        exhibits.push(t);
        const ry = x < 0 ? 0.5 : -0.5;
        if (i === 0) k.asset("brokenBust", { p: t, ry }, { state: { assembled: 2 } });
        else if (i === 1) k.asset("crackedVase", { p: t, ry }, { state: { repaired: 1 } });
        if (i >= 2) {
          vases.push({ p: t, ry });
          return;
        }
        const sp = [x + (x < 0 ? 0.35 : -0.35), 0, z + 0.62];
        k.asset("infoSign", { p: sp, ry: x < 0 ? 0.45 : -0.45 }, { variant: "museumPlaque", seed: i, params: { text: ["Roman Bust", "Greek Amphora"][i], text2: ["Marble, 2nd c. AD", "Terracotta, 520 BC"][i] } });
        plaques.push([sp[0], 1, sp[2]]);
      });
      k.instances("vase", vases, { variant: "bud" });
      for (const s of [-1, 1]) {
        const bed = fossilTable(k, s * 1.95, 0.25, Math.PI / 2);
        k.asset("fossilBone", { p: [bed[0], bed[1], bed[2] - 0.18], ry: s * 0.3 }, { variant: s < 0 ? "skull" : "claw" });
        k.asset("fossilBone", { p: [bed[0], bed[1], bed[2] + 0.25], ry: Math.PI / 2 }, { variant: s < 0 ? "tooth" : "vertebra" });
        exhibits.push([bed[0], 1.07, bed[2]]);
      }
      const vitX = colX + 1.15;
      for (const s of [-1, 1]) {
        const z = -0.1;
        const v = k.asset("displayCase", { p: [s * vitX, 0, z], ry: -s * Math.PI / 2 }, { variant: "vitrine", seed: s });
        exhibits.push(anchorOr(v, "top", [s * vitX, 1.13, z]));
      }
      const paintings = [];
      const pz = [-5.1, -0.1, 4.7];
      let scheme = 0;
      for (const s of [-1, 1]) {
        pz.forEach((z, i) => {
          const x = s * (w / 2 - 0.05);
          const ry = -s * Math.PI / 2;
          if (i === 0 && s < 0) {
            mural(k, [x, 2.3, z], ry, 3.4, 1.9);
            paintings.push([x - s * 0.06, 2.3, z]);
            pictureLight(k, x, 2.3 + 0.95 + 0.3, z, ry, 2);
            return;
          }
          const big = i !== 2;
          const pw = big ? 2 : 1.2;
          const ph = big ? 1.4 : 1.5;
          const cy = big ? 2.25 : 2.3;
          painting(k, [x, cy, z], ry, pw, ph, (scheme++ + (s > 0 ? 1 : 0)) % 4);
          paintings.push([x - s * 0.06, cy, z]);
          pictureLight(k, x, cy + ph / 2 + 0.25, z, ry, pw * 0.6);
        });
      }
      k.spotList("paintings", paintings);
      k.spotList("exhibits", exhibits);
      k.spotList("plaques", plaques);
      const benchPl = [
        { p: [-2.7, 0, -1.25] },
        { p: [2.7, 0, -1.25] },
        { p: [-vitX + 0.3, 0, -5.1], ry: Math.PI / 2 },
        { p: [vitX - 0.3, 0, -5.1], ry: -Math.PI / 2 },
        { p: [-vitX, 0, 4.7], ry: Math.PI / 2 },
        { p: [vitX, 0, 4.7], ry: -Math.PI / 2 }
      ];
      k.instances("bench", benchPl, { variant: "plain" });
      k.spotList("benches", benchPl.map((b) => [b.p[0], 0.45, b.p[2]]));
      const dz = front - 0.02;
      k.geo(new BoxGeometry(2.4, 3.2, 0.04), colorMat(1972760, "matte"), { p: [0, 1.6, dz] });
      k.geo(new BoxGeometry(2.2, 2.9, 0.02), colorMat(14674674, "glow"), { p: [0, 1.5, dz - 0.03] });
      k.geo(rbox(0.3, 3.6, 0.2, 0.02), "stone.marble", { p: [-1.35, 1.8, dz - 0.08] });
      k.geo(rbox(0.3, 3.6, 0.2, 0.02), "stone.marble", { p: [1.35, 1.8, dz - 0.08] });
      k.geo(rbox(3.2, 0.4, 0.26, 0.02), "stone.marble", { p: [0, 3.75, dz - 0.1] });
      k.spot("entrance", [0, 0, front - 0.6]);
      k.asset("signboard", { p: [-2.4, 0, front - 1.2], ry: Math.PI - 0.3 }, { variant: "banner", params: { text: "HALL OF GIANTS" } });
      k.asset("signboard", { p: [2.4, 0, front - 1.2], ry: Math.PI + 0.3 }, { variant: "banner", params: { text: "TOUR 11:00" } });
      k.instances("housePlant", [{ p: [-w / 2 + 0.5, 0, back + 0.5] }, { p: [w / 2 - 0.5, 0, back + 0.5] }], { variant: "snake" });
      k.asset("infoSign", { p: [0, 4.85, back + 0.06] }, { variant: "roomName", params: { text: "HALL OF GIANTS" } });
      k.spotList("tour", [[0, 0, front - 1.2], [0, 0, player[2]], [-1, 0, 1], [-1.2, 0, ropeZ + 0.7], [1, 0, 1], [vitX - 1, 0, 0.8]]);
      k.env({ sky: 15921128, horizon: 15129803, ground: 8022616, background: 2761760, fog: null, ibl: 0.3 });
      k.hemi(16773856, 5917244, 0.3);
      k.sun(16774372, 0.7, [0.3, 1, 0.35], { span: 10 });
      spotLight(k, [0, H - 0.45, -0.6], [0, 2, skZ], 16767392, 170, 0.55, { penumbra: 0.6, dist: 14 });
      spotLight(k, [0, H - 0.45, 3.6], top, 16769720, 24, 0.2, { penumbra: 0.5, dist: 9 });
      spotLight(k, [0, H - 0.45, 1.4], [0, 0.8, 0.25], 16773336, 50, 0.48, { penumbra: 0.65, dist: 9 });
    }
  }
};
export {
  museumHall
};
