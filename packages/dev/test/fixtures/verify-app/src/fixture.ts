/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createSystem,
  CylinderGeometry,
  Entity,
  Mesh,
  MeshStandardMaterial,
  Pressed,
  RayInteractable,
  SphereGeometry,
  Vector3,
} from '@iwsdk/core';
import { Ball, Game, Pad, Settings } from './fixture-components.js';

const TOUCH_M = 0.15;
const LIT_S = 0.4;

/** Four pads that light (and play a sound) on a controller touch or select, a bouncing ball, a game phase. */
export class FixtureSystem extends createSystem({
  pads: { required: [Pad] },
  pressed: { required: [Pad, Pressed] },
  games: { required: [Game] },
  balls: { required: [Ball] },
  settings: { required: [Settings] },
}) {
  private grip = new Vector3();
  private pad = new Vector3();
  private touching = new Set<Entity>();
  private audio: AudioContext | undefined;
  private buffer: AudioBuffer | undefined;

  init(): void {
    const geometry = new CylinderGeometry(0.12, 0.12, 0.04, 24);
    for (let i = 0; i < 4; i++) {
      const mesh = new Mesh(
        geometry,
        new MeshStandardMaterial({ color: '#33415c' }),
      );
      mesh.name = `Pad ${i + 1}`;
      mesh.position.set(-0.45 + i * 0.3, 0.9, -0.6);
      const entity = this.world.createTransformEntity(mesh);
      entity.addComponent(Pad);
      entity.addComponent(RayInteractable);
    }
    const ball = new Mesh(
      new SphereGeometry(0.1, 24, 16),
      new MeshStandardMaterial({ color: '#e0a030' }),
    );
    ball.name = 'Ball';
    ball.position.set(0, 1.4, -1.6);
    this.world.createTransformEntity(ball).addComponent(Ball);
    const game = this.world.createTransformEntity();
    game.object3D!.name = 'Game';
    game.addComponent(Game);
    this.queries.pressed.subscribe('qualify', (entity) => this.hit(entity));
  }

  private hit(entity: Entity): void {
    entity.setValue(Pad, 'lit', true);
    entity.setValue(Pad, 'timer', LIT_S);
    this.playSound();
  }

  /** A short tone from an AudioBuffer we fill (OscillatorNode does not exist on agent time). */
  private playSound(): void {
    this.audio ??= new AudioContext();
    if (!this.buffer) {
      const rate = this.audio.sampleRate;
      this.buffer = this.audio.createBuffer(1, Math.floor(rate * 0.2), rate);
      const samples = this.buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        samples[i] =
          Math.sin((2 * Math.PI * 440 * i) / rate) * (1 - i / samples.length);
      }
    }
    const settings = this.queries.settings.entities.values().next().value;
    const gain = this.audio.createGain();
    gain.gain.value = settings?.getValue(Settings, 'muted')
      ? 0
      : (settings?.getValue(Settings, 'volume') ?? 0.5);
    const source = this.audio.createBufferSource();
    source.buffer = this.buffer;
    source.connect(gain).connect(this.audio.destination);
    source.start();
  }

  update(delta: number): void {
    this.player.gripSpaces.right.getWorldPosition(this.grip);
    for (const entity of this.queries.pads.entities) {
      entity.object3D!.getWorldPosition(this.pad);
      const near = this.pad.distanceTo(this.grip) < TOUCH_M;
      if (near && !this.touching.has(entity)) {
        this.touching.add(entity);
        this.hit(entity);
      } else if (!near) {
        this.touching.delete(entity);
      }
      const timer = Math.max(0, entity.getValue(Pad, 'timer')! - delta);
      entity.setValue(Pad, 'timer', timer);
      if (timer === 0 && entity.getValue(Pad, 'lit')) {
        entity.setValue(Pad, 'lit', false);
      }
      const material = (entity.object3D as Mesh)
        .material as MeshStandardMaterial;
      material.emissive.set(
        entity.getValue(Pad, 'lit') ? '#ffd27a' : '#000000',
      );
    }
    for (const entity of this.queries.games.entities) {
      const clock = (entity.getValue(Game, 'clock')! + delta) % 1.5;
      entity.setValue(Game, 'clock', clock);
      entity.setValue(Game, 'phase', clock < 0.75 ? 'playing' : 'over');
    }
    for (const entity of this.queries.balls.entities) {
      const position = entity.object3D!.position;
      let vx = entity.getValue(Ball, 'vx')!;
      position.x += vx * delta;
      if (Math.abs(position.x) > 0.6) {
        position.x = Math.sign(position.x) * 0.6;
        vx = -vx;
        entity.setValue(Ball, 'vx', vx);
      }
    }
  }
}
