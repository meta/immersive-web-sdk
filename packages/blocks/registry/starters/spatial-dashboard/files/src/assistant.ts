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
  Vector3,
} from '@iwsdk/core';
import { headPosition } from './blocks/kit/pose.js';
import { ASSISTANT_LINES } from './content.js';

/**
 * The desk assistant. Its scene node also carries PokeInteractable (fingertip
 * taps), RayInteractable (rays and gaze + pinch) and an AudioSource (the
 * chime it plays, positional so it comes from the desk).
 */
export const Assistant = createComponent('Assistant', {}, 'Desk assistant that faces the user and chimes when tapped');

interface AssistantState {
  eyes: MeshStandardMaterial;
  restY: number;
  hop: number;
}

/** Seconds of the little hop (and eye flash) after a tap. */
const HOP_SECONDS = 0.45;
const HOP_HEIGHT = 0.03;

export class AssistantSystem extends createSystem({
  assistants: { required: [Assistant] },
  tapped: { required: [Assistant, Pressed] },
}) {
  private states = new Map<number, AssistantState>();
  private target = new Vector3();
  private self = new Vector3();
  private line = 0;
  /** Called with the assistant's reply on every tap (the welcome panel shows it). */
  onReply?: (text: string) => void;
  taps = 0;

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
          object.traverse((child) => {
            if (!(child instanceof Mesh)) return;
            if (child.name === 'assistant-halo') child.raycast = () => {};
            if (child.name === 'assistant-eye' && child.material instanceof MeshStandardMaterial) {
              source ??= child.material;
              child.material = eyes;
            }
          });
          if (source) eyes.copy(source);
          this.states.set(entity.index, { eyes, restY: object.position.y, hop: 0 });
        },
        true
      ),
      this.queries.assistants.subscribe('disqualify', (entity) => {
        this.states.get(entity.index)?.eyes.dispose();
        this.states.delete(entity.index);
      }),
      // Pressed arrives from a fingertip poke, a controller ray or gaze + pinch alike.
      this.queries.tapped.subscribe('qualify', (entity) => {
        AudioUtils.play(entity);
        const state = this.states.get(entity.index);
        if (state) state.hop = HOP_SECONDS;
        this.taps++;
        this.onReply?.(ASSISTANT_LINES[this.line++ % ASSISTANT_LINES.length]);
      }),
    );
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
      state.hop = Math.max(0, state.hop - delta);
      const t = state.hop / HOP_SECONDS;
      object.position.y = state.restY + Math.sin(Math.PI * t) * HOP_HEIGHT;
      state.eyes.emissiveIntensity = 0.9 + 2.2 * t;
    }
  }
}
