/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, createSystem, Entity, Sprite, Types } from '@iwsdk/core';
import { exposeDebug } from './debug.js';

// IWSDK's XR pointer raycaster has no camera, and THREE.Sprite.raycast dereferences raycaster.camera: the first
// pointer ray that touches any Sprite throws and stops the XR frame loop (v25 piano: black view on xr enter).
// Kit is installed with every starter, so guard it once here for block sprites and app sprites alike.
const spriteRaycast = Sprite.prototype.raycast;
if (!(spriteRaycast as { guarded?: boolean }).guarded) {
  const guarded: typeof spriteRaycast = function (this: Sprite, raycaster, intersects) {
    if (!raycaster.camera) return;
    spriteRaycast.call(this, raycaster, intersects);
  };
  (guarded as unknown as { guarded: boolean }).guarded = true;
  Sprite.prototype.raycast = guarded;
}

/**
 * Semantic tags on scene nodes. This is the contract between level design and
 * gameplay: the level marks nodes (`spawn_area`, `hud_anchor`, `ball_rack`...)
 * and blocks bind to those tags instead of node ids or positions.
 *
 * Scene JSON: `"components": { "SceneTag": { "tags": "spawn_area" } }`.
 * Several tags may be comma-separated.
 */
export const SceneTag = createComponent(
  'SceneTag',
  {
    tags: {
      type: Types.String,
      default: '',
      label: 'Tags',
      help: 'Comma-separated gameplay tags, for example spawn_area or hud_anchor.',
    },
  },
  'Gameplay tags that blocks bind to.',
);

const index = new Map<string, Set<Entity>>();

function parse(value: unknown): string[] {
  return String(value ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** Every entity currently carrying `tag`, in no particular order. */
export function tagged(tag: string): Entity[] {
  return [...(index.get(tag) ?? [])];
}

/** The first entity carrying `tag`, or undefined. */
export function firstTagged(tag: string): Entity | undefined {
  return index.get(tag)?.values().next().value;
}

export function hasTag(entity: Entity, tag: string): boolean {
  return (
    entity.hasComponent(SceneTag) &&
    parse(entity.getValue(SceneTag, 'tags')).includes(tag)
  );
}

/** Tag a code-created entity, for example a spawned prop. */
export function addTag(entity: Entity, tag: string): void {
  const tags = entity.hasComponent(SceneTag)
    ? parse(entity.getValue(SceneTag, 'tags'))
    : [];
  if (tags.includes(tag)) return;
  tags.push(tag);
  if (entity.hasComponent(SceneTag)) {
    entity.setValue(SceneTag, 'tags', tags.join(','));
    reindex(entity);
  } else {
    entity.addComponent(SceneTag, { tags: tags.join(',') });
  }
}

function unindex(entity: Entity): void {
  for (const set of index.values()) set.delete(entity);
}

function reindex(entity: Entity): void {
  unindex(entity);
  for (const tag of parse(entity.getValue(SceneTag, 'tags'))) {
    let set = index.get(tag);
    if (!set) index.set(tag, (set = new Set()));
    set.add(entity);
  }
}

/** Keeps the tag index in sync with the ECS. */
export class SceneTagSystem extends createSystem({
  tagged: { required: [SceneTag] },
}) {
  init(): void {
    exposeDebug('world', this.world);
    // Scene entities can exist before this system registers.
    for (const entity of this.queries.tagged.entities) reindex(entity);
    this.cleanupFuncs.push(
      this.queries.tagged.subscribe('qualify', reindex),
      this.queries.tagged.subscribe('disqualify', unindex),
      () => index.clear(),
    );
  }
}
