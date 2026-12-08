/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, RingGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { cloth } from "../parts/cloth.js";
const LINE = 0.05;
function courtLines(k, w, d, rimZ, baseZ) {
  const paint = colorMat(16777215, "satin");
  const key = colorMat(3108776, "satin");
  const y = 2e-3;
  const line = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    k.geo(new BoxGeometry(LINE, 4e-3, len), paint, { p: [(x0 + x1) / 2, y, (z0 + z1) / 2], r: [0, Math.atan2(x1 - x0, z1 - z0), 0] });
  };
  const hw = w / 2 - 1;
  const hd = d / 2 - 1;
  line(-hw, -hd, hw, -hd);
  line(-hw, hd, hw, hd);
  line(-hw, -hd, -hw, hd);
  line(hw, -hd, hw, hd);
  line(-hw, 0, hw, 0);
  k.geo(new RingGeometry(1.8 - LINE, 1.8, 48).rotateX(-Math.PI / 2), paint, { p: [0, y, 0] });
  k.geo(new RingGeometry(0, 1.8 - LINE, 48).rotateX(-Math.PI / 2), key, { p: [0, y - 5e-4, 0] });
  for (const s of [-1, 1]) {
    const bz = s * hd;
    const ft = bz - s * 5.8;
    k.geo(new BoxGeometry(4.9, 3e-3, 5.8), key, { p: [0, y - 5e-4, (bz + ft) / 2] });
    line(-2.45, bz, -2.45, ft);
    line(2.45, bz, 2.45, ft);
    line(-2.45, ft, 2.45, ft);
    k.geo(new RingGeometry(1.8 - LINE, 1.8, 40, 1, s < 0 ? 0 : Math.PI, Math.PI).rotateX(-Math.PI / 2), paint, { p: [0, y, ft] });
    const rz = bz - s * 1.6;
    const r3 = 6.75;
    k.geo(new RingGeometry(r3 - LINE, r3, 64, 1, s < 0 ? 0.25 : Math.PI + 0.25, Math.PI - 0.5).rotateX(-Math.PI / 2), paint, { p: [0, y, rz] });
    const ex = Math.cos(0.25) * r3;
    const ez = rz - s * Math.sin(0.25) * r3;
    line(-ex, bz, -ex, ez);
    line(ex, bz, ex, ez);
  }
  void rimZ;
  void baseZ;
}
const gymHall = {
  gymHall: {
    desc: "School / club sports hall: maple court with painted basketball lines and keys, wall-mounted hoops at both ends, padded lower walls under block walls with a high window band, steel roof trusses and pendant lights, bleachers, team benches, ball racks, mats, scoreboard and pennant banners",
    tags: ["gym", "sports", "hall", "basketball", "court", "arena", "pe", "fitness", "dodgeball", "volleyball", "indoor"],
    theme: "brightRetail",
    size: [20, 30],
    spots: {
      player: "free-throw line facing the hoop",
      work: "hoop rim centre (aim point)",
      hoop: "rim centre of the far hoop",
      hoop2: "rim centre of the hoop behind the player",
      customer: "opponent / coach on the key",
      queue: "team bench seat points (list)",
      ui: "beside the far hoop, high on the wall (scoreboard height)",
      balls: "ball rack slots (list)",
      court: "centre circle",
      bleachers: "bleacher seat points (list)",
      mats: "exercise mat tops (list)"
    },
    build(k) {
      const { w, d } = k;
      const H = 8;
      const back = -d / 2;
      const hd = d / 2 - 1;
      k.shell({
        h: H,
        wall: 15262422,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [2.2, 0.14], colors: [14725239, 14066795, 15252614, 13605730], grout: 10121288, stagger: true, gap: 3e-3, seed: k.seed }),
        ceiling: 4869719,
        skirting: "paint.dark",
        wainscot: { look: "paint.secondary", h: 2 }
      });
      if (!k.mr) {
        courtLines(k, w, d, back + 1.6, back);
        for (const z of [back + 0.03, -back - 0.03]) for (let x = -w / 2 + 1.2; x < w / 2; x += 1.2) k.bgGeo(new BoxGeometry(0.015, 1.96, 0.02), "paint.dark", { p: [x, 1, z] });
        for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) for (let z = -d / 2 + 1.2; z < d / 2; z += 1.2) k.bgGeo(new BoxGeometry(0.02, 1.96, 0.015), "paint.dark", { p: [x, 1, z] });
        for (let y = 2.3; y < 5.2; y += 0.4) {
          k.bgGeo(new BoxGeometry(w, 0.012, 0.01), 13222580, { p: [0, y, back + 5e-3] });
          k.bgGeo(new BoxGeometry(w, 0.012, 0.01), 13222580, { p: [0, y, -back - 5e-3] });
          k.bgGeo(new BoxGeometry(0.01, 0.012, d), 13222580, { p: [-w / 2 + 5e-3, y, 0] });
          k.bgGeo(new BoxGeometry(0.01, 0.012, d), 13222580, { p: [w / 2 - 5e-3, y, 0] });
        }
        const glass = colorMat(14216447, "glow");
        for (const s of [-1, 1]) {
          for (let z = -d / 2 + 1.5; z < d / 2 - 1; z += 3) {
            k.bgGeo(new BoxGeometry(0.04, 1.4, 2.6), glass, { p: [s * (w / 2 - 0.02), 6.1, z + 1.3] });
            k.bgGeo(new BoxGeometry(0.08, 1.5, 0.12), "metal.dark", { p: [s * (w / 2 - 0.04), 6.1, z] });
          }
          k.bgGeo(new BoxGeometry(0.1, 0.08, d), "metal.dark", { p: [s * (w / 2 - 0.05), 5.35, 0] });
          k.bgGeo(new BoxGeometry(0.1, 0.08, d), "metal.dark", { p: [s * (w / 2 - 0.05), 6.85, 0] });
        }
        for (let z = -d / 2 + 2.5; z < d / 2; z += 5) {
          k.geo(new BoxGeometry(w, 0.14, 0.14), "metal.dark", { p: [0, H - 0.25, z] });
          k.geo(new BoxGeometry(w, 0.1, 0.1), "metal.dark", { p: [0, H - 1.2, z] });
          for (let x = -w / 2; x < w / 2 - 0.1; x += 1.25) k.geo(rod([x, H - 1.2, z], [x + 1.25, H - 0.25, z], 0.03, 0.03, 5), "metal.dark");
          for (const x of [-w / 4, w / 4]) {
            k.geo(rod([x, H - 1.2, z], [x, H - 2, z], 8e-3), "metal.dark");
            k.geo(new CylinderGeometry(0.35, 0.45, 0.25, 16), "metal.brushed", { p: [x, H - 2.1, z] });
            k.geo(new CylinderGeometry(0.42, 0.42, 0.02, 16), colorMat(16776175, "glow"), { p: [x, H - 2.23, z] });
          }
        }
      }
      const hoop = (z, ry) => {
        const h = k.asset("basketballHoop", { p: [0, 2.9, z], ry }, { variant: "wall" });
        h?.updateMatrixWorld(true);
        const r = h ? anchorPosition(h, "rim") : null;
        return r ? [r.x, r.y, r.z] : [0, 3.05, z - Math.sign(z) * 0.83];
      };
      const rim = hoop(k.mr ? -1.5 : back + 0.35, 0);
      k.spot("work", rim);
      k.spot("hoop", rim);
      if (!k.mr) {
        k.spot("hoop2", hoop(-back - 0.35, Math.PI));
        k.geo(rbox(0.12, 0.9, 0.5, 0.01), "metal.dark", { p: [0, 3.3, back + 0.25] });
        k.geo(rbox(0.12, 0.9, 0.5, 0.01), "metal.dark", { p: [0, 3.3, -back - 0.25] });
      } else k.spot("hoop2", rim);
      const ftZ = k.mr ? rim[2] + 3 : back + 1 + 5.8;
      k.spot("player", [0, 0, ftZ + 0.15], Math.PI);
      k.spot("customer", [1.7, 0, ftZ - 2.2], 0);
      k.spot("court", [0, 0, 0]);
      k.spot("ui", [-3.2, 3.6, k.mr ? rim[2] : back + 0.4]);
      const ballSlots = [];
      const racks = k.mr ? [[1.4, rim[2] + 1.5, -Math.PI / 2]] : [[w / 2 - 1, ftZ - 1.5, -Math.PI / 2], [w / 2 - 1, ftZ + 1.2, -Math.PI / 2]];
      for (const [x, z, ry] of racks) {
        const r = k.asset("ballRack", { p: [x, 0, z], ry }, { variant: "basketball" });
        r?.updateMatrixWorld(true);
        for (let i = 0; i < 10; i++) {
          const p = r ? anchorPosition(r, `slot${i}`) : null;
          if (p) ballSlots.push([p.x, p.y, p.z]);
        }
      }
      k.spotList("balls", ballSlots);
      if (k.mr) {
        k.spotList("queue", []);
        k.spotList("bleachers", []);
        k.spotList("mats", []);
        k.hemi(16777215, 11569760, 1);
        k.sun(16774888, 1.6, [0.4, 1, 0.5], { span: 3 });
        return;
      }
      k.geo(rbox(3.2, 1.5, 0.25, 0.04), "paint.dark", { p: [-3.2, 4.5, back + 0.14] });
      k.geo(new BoxGeometry(1.1, 0.6, 0.02), colorMat(16733491, "glow"), { p: [-3.9, 4.6, back + 0.27] });
      k.geo(new BoxGeometry(1.1, 0.6, 0.02), colorMat(5619967, "glow"), { p: [-2.5, 4.6, back + 0.27] });
      k.geo(new BoxGeometry(0.6, 0.25, 0.02), colorMat(16767050, "glow"), { p: [-3.2, 4.05, back + 0.27] });
      const seats = [];
      for (const z of [-5, 1.3]) {
        const b = k.asset("bleachers", { p: [-w / 2 + 2.2, 0, z], ry: Math.PI / 2 });
        b?.updateMatrixWorld(true);
        for (let i = 0; i < 50; i += 5) {
          const p = b ? anchorPosition(b, `seat${i}`) : null;
          if (p) seats.push([p.x, p.y, p.z]);
        }
      }
      k.spotList("bleachers", seats);
      k.solid([4.2, 3.3, 13], [-w / 2 + 2.1, 1.65, -1.85]);
      const bench = [];
      for (const z of [-2.2, 2.2]) {
        k.asset("bench", { p: [w / 2 - 0.5, 0, z], ry: -Math.PI / 2 }, { variant: "plain" });
        for (const dz of [-0.4, 0, 0.4]) bench.push([w / 2 - 0.5, 0.45, z + dz]);
      }
      k.spotList("queue", bench);
      const mats = [];
      for (let i = 0; i < 4; i++) {
        const x = w / 2 - 1.2 - i * 0.75;
        k.asset("exerciseMat", { p: [x, 0, back + 2] });
        mats.push([x, 0.02, back + 2]);
      }
      k.spotList("mats", mats);
      k.instances("kettlebell", [{ p: [w / 2 - 0.6, 0, back + 3.4] }, { p: [w / 2 - 0.6, 0, back + 3.75] }, { p: [w / 2 - 0.6, 0, back + 4.1] }]);
      k.asset("ball", { p: [0.9, 0, ftZ - 0.6] }, { variant: "basketball" });
      k.asset("ball", { p: [-4, 0, ftZ - 3] }, { variant: "basketball" });
      k.asset("guideCoach", { p: [w / 2 - 1.7, 0, ftZ - 3.8], ry: -2.2 }, { variant: "fitnessCoach" });
      k.asset("wallClock", { p: [3.6, 4.3, back + 0.02] }, { variant: "station" });
      k.asset("bin", { p: [w / 2 - 0.45, 0, -back - 1.5] }, { variant: "recycling" });
      const colours = ["fabric.primary", "fabric.secondary", "fabric.accent", "fabric.dark"];
      for (let i = 0; i < 4; i++) {
        const x = 2.6 + i * 1.6;
        cloth(k.b.at({ p: [x, 7, back + 0.04] }), { w: 1.1, h: 1.6, look: colours[i], look2: "fabric.light", stripes: 2, scallops: 1, scallopDepth: 0.5, seed: i });
      }
      k.env({ sky: 16777215, horizon: 15920354, ground: 11569760, background: 14474460, fog: null, ibl: 0.8 });
      k.hemi(16775920, 11569760, 1.1);
      k.sun(16774888, 1.4, [0.5, 1, 0.3], { span: 16 });
      for (const z of [back + 5, 0, -back - 5]) k.lamp([0, H - 2.5, z], 16774886, 18, 16, 1.2);
    }
  }
};
export {
  gymHall
};
