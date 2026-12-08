/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Scene inspection on a booted World: which entities are interactable, and
// whether each UI panel can actually be seen from the start camera
// (inside the view frustum, and not hidden behind other geometry).
//
// `THREE` is the project's own three build (same version the app bundles);
// Raycaster/Frustum only need duck-typed Object3D/Ray/Matrix4 values.

const INTERACTABLE = /Interactable|Grabbable/;
const PANELISH = /PanelUI|PanelDocument|ScreenSpace/;

function componentIds(entity) {
  try {
    return entity.getComponents().map((c) => c.id ?? c.name ?? '?');
  } catch {
    return [];
  }
}

const round = (v) => Math.round(v * 100) / 100;
const fmt = (v) => `[${round(v.x)}, ${round(v.y)}, ${round(v.z)}]`;

const meaningful = (n) => n && !/^blob:|^LevelRoot$|^Scene$/.test(n);
function nameOf(obj) {
  let o = obj;
  for (let depth = 0; o && depth < 3; depth++, o = o.parent) {
    if (meaningful(o.name)) return o.name;
  }
  return obj?.type ?? 'unnamed';
}

function isVisibleInScene(obj) {
  let o = obj;
  while (o) {
    if (o.visible === false) return false;
    o = o.parent;
  }
  return true;
}

function isDescendant(obj, ancestor) {
  let o = obj?.parent;
  while (o) {
    if (o === ancestor) return true;
    o = o.parent;
  }
  return false;
}

// @pmndrs/uikit components are Meshes carrying inputProperties/initialClasses.
function hasUIKitContent(root) {
  let found = false;
  root.traverse((o) => {
    if (!found && 'inputProperties' in o && 'initialClasses' in o) found = true;
  });
  return found;
}

// Box3.setFromObject throws on objects whose geometry cannot produce a
// bounding box (some UIKit internals); accumulate per mesh instead.
function safeBox(THREE, root) {
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const g = o.geometry;
    if (!g || o.visible === false) return;
    try {
      if (!g.boundingBox) g.computeBoundingBox?.();
      if (!g.boundingBox || g.boundingBox.isEmpty?.()) return;
      tmp.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      box.union(tmp);
    } catch {
      /* skip */
    }
  });
  return box;
}

export function inspectWorld(world, THREE, { checkVisibility = true } = {}) {
  const out = { interactables: [], panels: [], warnings: [] };
  // elics keeps live entities in indexLookup (pool is the free list).
  const pool = world.entityManager?.indexLookup ?? [];
  for (const entity of pool) {
    if (!entity?.active) continue;
    const ids = componentIds(entity);
    const inter = ids.filter((id) => INTERACTABLE.test(id));
    const panelIds = ids.filter((id) => PANELISH.test(id));
    if (!inter.length && !panelIds.length) continue;
    const obj = entity.object3D;
    const pos = obj?.getWorldPosition ? obj.getWorldPosition(new THREE.Vector3()) : null;
    const entry = {
      entity: entity.index,
      name: obj ? nameOf(obj) : undefined,
      components: [...inter, ...panelIds],
      position: pos ? [round(pos.x), round(pos.y), round(pos.z)] : null,
    };
    if (inter.length) out.interactables.push(entry);
    const panel =
      panelIds.length > 0 ||
      (ids.some((id) => /RayInteractable/.test(id)) && ids.some((id) => /PokeInteractable/.test(id))) ||
      (inter.length > 0 && obj && hasUIKitContent(obj));
    if (panel && obj) out.panels.push({ ...entry, _obj: obj });
  }

  if (checkVisibility && THREE && world.camera) {
    const camera = world.camera;
    world.scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const raycaster = new THREE.Raycaster();
    for (const p of out.panels) {
      const obj = p._obj;
      let box = safeBox(THREE, obj);
      // UIKit internals sometimes report boxes anchored at the origin; fall back
      // to a small box around the panel if the computed one looks implausible.
      const anchor = obj.getWorldPosition(new THREE.Vector3());
      if (!box.isEmpty()) {
        const sz = box.getSize(new THREE.Vector3());
        if (Math.max(sz.x, sz.y, sz.z) > 4 || box.distanceToPoint(anchor) > 0.5) {
          box = new THREE.Box3().setFromCenterAndSize(anchor, new THREE.Vector3(0.4, 0.3, 0.02));
        }
      }
      const center = box.isEmpty() ? obj.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
      // Sample the centre plus four inset points of the box.
      const samples = [center];
      if (!box.isEmpty()) {
        const s = box.getSize(new THREE.Vector3()).multiplyScalar(0.3);
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          samples.push(center.clone().add(new THREE.Vector3(dx * s.x, dy * s.y, dx * s.z)));
        }
      }
      p.eye = [round(eye.x), round(eye.y), round(eye.z)];
      const inView = samples.filter((pt) => frustum.containsPoint(pt)).length;
      let blocked = 0;
      const blockers = new Map();
      for (const pt of samples) {
        const dir = pt.clone().sub(eye);
        const dist = dir.length();
        if (dist < 1e-3) continue;
        raycaster.set(eye, dir.normalize());
        raycaster.far = dist - 0.03;
        let hits = [];
        try {
          hits = raycaster.intersectObject(world.scene, true);
        } catch {
          hits = [];
        }
        const hit = hits.find(
          (h) =>
            h.object !== obj &&
            !isDescendant(h.object, obj) &&
            // Things parented to the camera (held props, reticles) move with the
            // head; they are not scene geometry that hides a panel.
            !isDescendant(h.object, camera) &&
            h.object.isMesh &&
            isVisibleInScene(h.object) &&
            h.object.material?.visible !== false &&
            !(h.object.material?.transparent && (h.object.material?.opacity ?? 1) < 0.3),
        );
        if (hit && process.env.SMOKE_DEBUG) {
          const chain = [];
          for (let o = hit.object; o; o = o.parent) chain.push(`${o.type}:${o.name || ''}`);
          out.debug = out.debug ?? [];
          out.debug.push({ d: round(hit.distance), target: round(dist), geo: hit.object.geometry?.type, chain: chain.slice(0, 8).join(' < ') });
        }
        if (hit) {
          blocked += 1;
          const n = nameOf(hit.object);
          blockers.set(n, (blockers.get(n) ?? 0) + 1);
        }
      }
      p.distance = round(center.distanceTo(eye));
      p.center = [round(center.x), round(center.y), round(center.z)];
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        p.size = [round(size.x), round(size.y), round(size.z)];
      }
      p.inView = `${inView}/${samples.length}`;
      p.occluded = `${blocked}/${samples.length}`;
      if (blockers.size) p.occludedBy = [...blockers.keys()].slice(0, 3);
      const label = p.name ?? `entity ${p.entity}`;
      if (inView === 0) {
        out.warnings.push(`panel "${label}" is outside the start view (camera at ${fmt(eye)}, panel at ${fmt(center)})`);
      }
      if (blocked * 2 > samples.length) {
        out.warnings.push(`panel "${label}" is mostly hidden behind ${p.occludedBy.join(', ')} from the start camera`);
      }
      p.hidden = inView === 0 || blocked * 2 > samples.length;
    }
  }
  for (const p of out.panels) delete p._obj;
  return out;
}
