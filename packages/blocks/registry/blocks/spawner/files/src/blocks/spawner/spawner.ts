/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createComponent,
  createSystem,
  Entity,
  Object3D,
  Quaternion,
  Types,
  Vector3,
} from '@iwsdk/core';
import { game } from '../game-state/game-state.js';
import { emit, on } from '../kit/events.js';
import { tagged } from '../kit/tags.js';

/**
 * Size of a spawn region on a node tagged `spawn_area`, in the node's local
 * space. A tagged node without SpawnArea is a single spawn point.
 */
export const SpawnArea = createComponent(
  'SpawnArea',
  {
    size: { type: Types.Vec3, default: [2, 1, 0.2], label: 'Size (m)' },
  },
  'Box region in which spawners place new objects.',
);

/** Marks an entity created by the spawner. */
export const Spawned = createComponent(
  'Spawned',
  {
    prefab: { type: Types.String, default: '' },
    age: { type: Types.Float32, default: 0 },
  },
  'Created by the spawner; removed on reset.',
);

/** Counts down to the next wave spawn. Lives on the `game-state` entity. */
export const SpawnTimer = createComponent(
  'SpawnTimer',
  {
    remaining: { type: Types.Float32, default: 0 },
  },
  'Seconds until the next wave spawn.',
);

export interface SpawnPoint {
  position: Vector3;
  /** Optional facing; defaults to facing the player. */
  quaternion?: Quaternion;
  /** Free-form label, e.g. 'wall' or 'floor' from room surfaces. */
  surface?: string;
}

export interface PrefabContext {
  world: import('@iwsdk/core').World;
  point: SpawnPoint;
  /** Seconds since the round started; use it to scale difficulty. */
  elapsed: number;
  /** Index of this spawn in the round. */
  index: number;
}

export interface Prefab {
  /** Build the Object3D for one instance. Called once per spawn. */
  create(context: PrefabContext): Object3D;
  /** Configure the entity after it exists, e.g. add Target or physics. */
  setup?(entity: Entity, context: PrefabContext): void;
  /** Relative chance when several prefabs are in a wave. Default 1. */
  weight?: number;
}

export interface WaveOptions {
  /** Prefab names to draw from (weighted). */
  prefabs: string[];
  /** Seconds between spawns at round start. */
  interval: number;
  /** Fastest interval the ramp reaches. */
  minInterval: number;
  /** Interval reduction per second of play (difficulty ramp). */
  rampPerSecond: number;
  /** Cap on live spawned objects. */
  maxAlive: number;
  /** Scene tag of spawn regions. */
  regionTag: string;
  /** Spawn only while the game is playing. */
  onlyWhilePlaying: boolean;
  /** Turn spawned objects to face the player. */
  facePlayer: boolean;
  /**
   * Use only provider points (e.g. real room surfaces) whenever a provider
   * has any; tagged regions then act as a fallback.
   */
  preferProviders: boolean;
  /** Remove live spawned objects when the round ends. */
  clearOnEnd: boolean;
}

const prefabs = new Map<string, Prefab>();
const providers = new Set<() => SpawnPoint[]>();
const wave: WaveOptions = {
  prefabs: [],
  interval: 1.2,
  minInterval: 0.45,
  rampPerSecond: 0.012,
  maxAlive: 6,
  regionTag: 'spawn_area',
  onlyWhilePlaying: true,
  facePlayer: true,
  preferProviders: false,
  clearOnEnd: true,
};
let enabled = true;
let spawnIndex = 0;
let worldRef: import('@iwsdk/core').World | null = null;

export function registerPrefab(name: string, prefab: Prefab): void {
  prefabs.set(name, prefab);
  if (wave.prefabs.length === 0) wave.prefabs = [name];
}

export function configureWaves(next: Partial<WaveOptions>): void {
  Object.assign(wave, next);
}

export function setSpawning(value: boolean): void {
  enabled = value;
}

/**
 * Add a source of spawn points besides tagged scene regions (room surfaces,
 * procedural rings...). Return an empty array when it has nothing yet.
 */
export function addSpawnPointProvider(provider: () => SpawnPoint[]): () => void {
  providers.add(provider);
  return () => providers.delete(provider);
}

const tmpSize = new Vector3();
const tmpLocal = new Vector3();

/** Every spawn point available right now: tagged regions plus providers. */
export function collectSpawnPoints(): SpawnPoint[] {
  const provided: SpawnPoint[] = [];
  for (const provider of providers) provided.push(...provider());
  if (wave.preferProviders && provided.length > 0) return provided;
  const points: SpawnPoint[] = [];
  for (const entity of tagged(wave.regionTag)) {
    const object = entity.object3D;
    if (!object) continue;
    object.updateWorldMatrix(true, false);
    if (entity.hasComponent(SpawnArea)) {
      const size = entity.getVectorView(SpawnArea, 'size');
      tmpSize.set(size[0], size[1], size[2]);
      tmpLocal.set(
        (Math.random() - 0.5) * tmpSize.x,
        (Math.random() - 0.5) * tmpSize.y,
        (Math.random() - 0.5) * tmpSize.z,
      );
      points.push({ position: tmpLocal.clone().applyMatrix4(object.matrixWorld) });
    } else {
      points.push({ position: object.getWorldPosition(new Vector3()) });
    }
  }
  return points.concat(provided);
}

function pickPrefab(): [string, Prefab] | null {
  const options = wave.prefabs
    .map((name) => [name, prefabs.get(name)] as const)
    .filter((entry): entry is [string, Prefab] => entry[1] !== undefined);
  if (options.length === 0) return null;
  const total = options.reduce((sum, [, p]) => sum + (p.weight ?? 1), 0);
  let roll = Math.random() * total;
  for (const option of options) {
    roll -= option[1].weight ?? 1;
    if (roll <= 0) return option;
  }
  return options[options.length - 1];
}

/**
 * Spawn one instance now. Returns the entity, or null when there is no prefab
 * or spawn point. Works in any phase; the wave timer uses it while playing.
 */
export function spawn(name?: string, point?: SpawnPoint): Entity | null {
  if (!worldRef) return null;
  const entry = name ? ([name, prefabs.get(name)] as const) : pickPrefab();
  if (!entry || !entry[1]) return null;
  const [prefabName, prefab] = entry;
  const candidates = point ? [point] : collectSpawnPoints();
  if (candidates.length === 0) return null;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  const context: PrefabContext = {
    world: worldRef,
    point: chosen,
    elapsed: game.elapsed,
    index: spawnIndex++,
  };
  const object = prefab.create(context);
  object.position.copy(chosen.position);
  if (chosen.quaternion) object.quaternion.copy(chosen.quaternion);
  const entity = worldRef.createTransformEntity(object);
  entity.addComponent(Spawned, { prefab: prefabName });
  prefab.setup?.(entity, context);
  emit('spawn', { entity, prefab: prefabName });
  return entity;
}

/** Remove one spawned entity (emits `despawn`). */
export function despawn(entity: Entity): void {
  if (!entity.active) return;
  const prefab = entity.hasComponent(Spawned)
    ? (entity.getValue(Spawned, 'prefab') ?? '')
    : '';
  emit('despawn', { entity, prefab });
  entity.dispose();
}

export class SpawnerSystem extends createSystem({
  spawned: { required: [Spawned] },
}) {
  private headPosition = new Vector3();

  private get timer(): number {
    const entity = game.entity;
    return entity?.hasComponent(SpawnTimer) ? (entity.getValue(SpawnTimer, 'remaining') ?? 0) : 0;
  }

  private set timer(remaining: number) {
    const entity = game.entity;
    if (entity?.hasComponent(SpawnTimer)) entity.setValue(SpawnTimer, 'remaining', remaining);
    else entity?.addComponent(SpawnTimer, { remaining });
  }

  init(): void {
    worldRef = this.world;
    this.cleanupFuncs.push(
      on('reset', () => {
        this.timer = 0.6;
        spawnIndex = 0;
        for (const entity of [...this.queries.spawned.entities]) despawn(entity);
      }),
      on('phase', ({ phase }) => {
        if (phase === 'over' && wave.clearOnEnd) {
          for (const entity of [...this.queries.spawned.entities]) despawn(entity);
        }
      }),
    );
  }

  update(delta: number): void {
    for (const entity of this.queries.spawned.entities) {
      entity.setValue(Spawned, 'age', (entity.getValue(Spawned, 'age') ?? 0) + delta);
    }
    if (!enabled || (wave.onlyWhilePlaying && !game.playing)) return;
    this.timer -= delta;
    if (this.timer > 0) return;
    const interval = Math.max(
      wave.minInterval,
      wave.interval - wave.rampPerSecond * game.elapsed,
    );
    this.timer = interval;
    if (this.queries.spawned.entities.size >= wave.maxAlive) return;
    const entity = spawn();
    if (entity?.object3D && wave.facePlayer) {
      this.player.head.getWorldPosition(this.headPosition);
      this.headPosition.y = entity.object3D.position.y;
      entity.object3D.lookAt(this.headPosition);
    }
  }
}
