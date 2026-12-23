/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createSystem,
  Entity,
  Quaternion,
  Vector3,
  XRPlane,
} from '@iwsdk/core';
import { addSpawnPointProvider, type SpawnPoint } from '../spawner/spawner.js';

export type Surface = 'wall' | 'floor' | 'table' | 'any';

export interface RoomSpawnOptions {
  /** Which real surfaces may host spawns. */
  surfaces: Surface[];
  /** Distance off the surface, meters. */
  offset: number;
  /** Height band for wall spawns, meters above the floor. */
  wallHeight: [number, number];
  /**
   * Seconds without detected planes before falling back to a virtual room
   * ring around the player (browser, emulator, or a room never scanned).
   */
  fallbackAfter: number;
  /** Radius of the virtual fallback ring. */
  fallbackRadius: number;
  /**
   * Prefer spawn points within this many degrees of where the player looks,
   * so things rarely appear behind them. 180 allows the whole room.
   */
  maxAngleFromView: number;
}

const options: RoomSpawnOptions = {
  surfaces: ['wall'],
  offset: 0.06,
  wallHeight: [0.9, 1.8],
  fallbackAfter: 2.5,
  fallbackRadius: 1.8,
  maxAngleFromView: 70,
};

export function configureRoomSpawns(next: Partial<RoomSpawnOptions>): void {
  Object.assign(options, next);
}

const NORMAL = new Vector3(0, 1, 0);

function classify(entity: Entity): Surface {
  const plane = entity.getValue(XRPlane, '_plane') as
    | (globalThis.XRPlane & { semanticLabel?: string })
    | undefined;
  const label = plane?.semanticLabel?.toLowerCase() ?? '';
  if (label.includes('table') || label.includes('desk')) return 'table';
  if (plane?.orientation === 'vertical' || label.includes('wall')) return 'wall';
  if (label.includes('floor') || (entity.object3D?.position.y ?? 1) < 0.3) return 'floor';
  return 'table';
}

/** Seconds without detected planes, kept outside the system so a reload does not start the wait again. */
let waited = 0;

/**
 * Turns detected room planes into spawn points for the spawner, so things can
 * pop out of your real walls, floor or tables. Falls back to a virtual ring
 * when no planes arrive.
 */
export class RoomSpawnSystem extends createSystem({
  planes: { required: [XRPlane] },
}) {
  private head = new Vector3();

  init(): void {
    this.cleanupFuncs.push(addSpawnPointProvider(() => this.points()));
  }

  update(delta: number): void {
    if (this.queries.planes.entities.size === 0) waited += delta;
  }

  /** Planes currently usable as spawn surfaces. */
  surfaces(): Array<{ entity: Entity; surface: Surface }> {
    const out: Array<{ entity: Entity; surface: Surface }> = [];
    for (const entity of this.queries.planes.entities) {
      const surface = classify(entity);
      if (options.surfaces.includes('any') || options.surfaces.includes(surface)) {
        out.push({ entity, surface });
      }
    }
    return out;
  }

  private points(): SpawnPoint[] {
    const surfaces = this.surfaces();
    if (surfaces.length === 0) {
      return waited >= options.fallbackAfter ? this.fallback() : [];
    }
    const points: SpawnPoint[] = [];
    for (const { entity, surface } of surfaces) {
      const object = entity.object3D;
      const plane = entity.getValue(XRPlane, '_plane') as globalThis.XRPlane | undefined;
      if (!object || !plane) continue;
      object.updateWorldMatrix(true, false);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of plane.polygon) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
      }
      const local = new Vector3(
        minX + Math.random() * (maxX - minX),
        options.offset,
        minZ + Math.random() * (maxZ - minZ),
      );
      const position = local.applyMatrix4(object.matrixWorld);
      if (surface === 'wall') {
        const [low, high] = options.wallHeight;
        position.y = Math.min(high, Math.max(low, position.y));
      }
      const quaternion = object.getWorldQuaternion(new Quaternion());
      // Plane +Y is the surface normal; aim the spawned object's +Z out of it.
      const normal = NORMAL.clone().applyQuaternion(quaternion);
      const facing = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal);
      points.push({ position, quaternion: facing, surface });
    }
    return this.inView(points);
  }

  /** Points within maxAngleFromView of the view direction, or all when none are. */
  private inView(points: SpawnPoint[]): SpawnPoint[] {
    if (options.maxAngleFromView >= 180) return points;
    this.player.head.getWorldPosition(this.head);
    const forward = new Vector3(0, 0, -1).applyQuaternion(
      this.player.head.getWorldQuaternion(new Quaternion()),
    );
    forward.y = 0;
    forward.normalize();
    const limit = Math.cos((options.maxAngleFromView * Math.PI) / 180);
    const visible = points.filter((point) => {
      const to = point.position.clone().sub(this.head);
      to.y = 0;
      return to.lengthSq() > 0 && to.normalize().dot(forward) >= limit;
    });
    return visible.length > 0 ? visible : points;
  }

  private fallback(): SpawnPoint[] {
    this.player.head.getWorldPosition(this.head);
    const points: SpawnPoint[] = [];
    for (let i = 0; i < 8; i++) {
      // Front half-ring so spawns stay visible.
      const angle = -Math.PI / 2 + ((i + Math.random()) / 8) * Math.PI - Math.PI / 2;
      const position = new Vector3(
        this.head.x + Math.cos(angle) * options.fallbackRadius,
        options.wallHeight[0] + Math.random() * (options.wallHeight[1] - options.wallHeight[0]),
        this.head.z + Math.sin(angle) * options.fallbackRadius,
      );
      const toward = new Vector3(this.head.x - position.x, 0, this.head.z - position.z).normalize();
      points.push({
        position,
        quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), toward),
        surface: 'wall',
      });
    }
    return points;
  }
}
