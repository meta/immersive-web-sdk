/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AudioUtils,
  createComponent,
  createSystem,
  Mesh,
  MeshStandardMaterial,
  Pressed,
  Types,
  Vector3,
} from '@iwsdk/core';
import { headPosition } from './blocks/kit/pose.js';
import { ASSISTANT_LINES } from './content.js';

/**
 * The desk assistant. Its scene node also carries PokeInteractable (fingertip
 * taps), RayInteractable (rays and gaze + pinch) and an AudioSource (the
 * chime it plays, positional so it comes from the desk).
 */
export const Assistant = createComponent(
  'Assistant',
  {
    /** Seconds left of the hop after a tap. */
    hop: { type: Types.Float32, default: 0 },
    taps: { type: Types.Int32, default: 0 },
  },
  'Desk assistant that faces the user and chimes when tapped',
);

interface AssistantState {
  eyes: MeshStandardMaterial;
  restY: number;
  /** Put the prototype's eye material back. */
  release(): void;
}

/** Seconds of the little hop (and eye flash) after a tap. */
const HOP_SECONDS = 0.45;
const HOP_HEIGHT = 0.03;
/** Height above the desk with `hop` seconds left. */
const hopHeight = (hop: number) => Math.sin((Math.PI * hop) / HOP_SECONDS) * HOP_HEIGHT;
const eyeGlow = (hop: number) => 0.9 + (2.2 * hop) / HOP_SECONDS;

let onReply: ((text: string) => void) | undefined;
/** Run `fn` with the assistant's reply on every tap (the welcome panel shows it). */
export function onAssistantReply(fn: (text: string) => void): void {
  onReply = fn;
}

export class AssistantSystem extends createSystem({
  assistants: { required: [Assistant] },
  tapped: { required: [Assistant, Pressed] },
}) {
  private states = new Map<number, AssistantState>();
  private target = new Vector3();
  private self = new Vector3();

  init(): void {
    this.cleanupFuncs.push(
      this.queries.assistants.subscribe(
        'qualify',
        (entity) => {
          const object = entity.object3D;
          if (!object) return;
          // Instances share the prototype's eye material: clone it so the flash
          // is per assistant. Decoration (the halo) never takes rays or pokes.
          const eyes = new MeshStandardMaterial();
          let source: MeshStandardMaterial | undefined;
          const eyeMeshes: Mesh[] = [];
          object.traverse((child) => {
            if (!(child instanceof Mesh)) return;
            if (child.name === 'assistant-halo') child.raycast = () => {};
            if (child.name === 'assistant-eye' && child.material instanceof MeshStandardMaterial) {
              source ??= child.material;
              child.material = eyes;
              eyeMeshes.push(child);
            }
          });
          if (source) eyes.copy(source);
          const release = () => {
            for (const mesh of eyeMeshes) mesh.material = source!;
            eyes.dispose();
          };
          const hop = entity.getValue(Assistant, 'hop')!;
          eyes.emissiveIntensity = eyeGlow(hop);
          // It can be in the middle of a hop after a reload.
          this.states.set(entity.index, { eyes, restY: object.position.y - hopHeight(hop), release });
        },
        true
      ),
      this.queries.assistants.subscribe('disqualify', (entity) => {
        this.states.get(entity.index)?.release();
        this.states.delete(entity.index);
      }),
      () => this.states.forEach((state) => state.release()),
      // Pressed arrives from a fingertip poke, a controller ray or gaze + pinch alike.
      this.queries.tapped.subscribe('qualify', (entity) => {
        AudioUtils.play(entity);
        entity.setValue(Assistant, 'hop', HOP_SECONDS);
        const taps = entity.getValue(Assistant, 'taps')!;
        entity.setValue(Assistant, 'taps', taps + 1);
        onReply?.(ASSISTANT_LINES[taps % ASSISTANT_LINES.length]);
      }),
    );
  }

  /** Taps so far (test hook). */
  get taps(): number {
    let taps = 0;
    for (const entity of this.queries.assistants.entities) taps += entity.getValue(Assistant, 'taps')!;
    return taps;
  }

  update(delta: number): void {
    headPosition(this.player.head, this.target);
    for (const entity of this.queries.assistants.entities) {
      const object = entity.object3D;
      const state = this.states.get(entity.index);
      if (!object || !state) continue;
      // Turn to face the user around the vertical axis only.
      object.getWorldPosition(this.self);
      this.target.y = this.self.y;
      object.lookAt(this.target);
      const hop = Math.max(0, entity.getValue(Assistant, 'hop')! - delta);
      entity.setValue(Assistant, 'hop', hop);
      object.position.y = state.restY + hopHeight(hop);
      state.eyes.emissiveIntensity = eyeGlow(hop);
    }
  }
}
