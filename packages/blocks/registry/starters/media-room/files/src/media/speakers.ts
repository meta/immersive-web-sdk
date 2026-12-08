/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Pressable spatial-audio speakers. Each scene node with Speaker + AudioSource
 * plays on Pressed (fingertip poke or ray + trigger/pinch) through
 * AudioUtils.play; the AudioSource's playbackMode decides what a second press
 * does. A label on the stand names the mode and reports what the last press
 * did, the ring glows and the woofer pumps while it plays.
 */

import {
  AudioSource,
  AudioUtils,
  createSystem,
  Entity,
  Hovered,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Pressed,
  Vector3,
} from '@iwsdk/core';
import { type CanvasPlane, createCanvasPlane, fitText, roundRect } from './canvas-plane.js';
import { Speaker } from './components.js';
import { hex, media, MODE_INFO, requireConfig, type SpeakerView } from './state.js';
import { SOUND_SECONDS, soundUrl } from './synth.js';

interface SpeakerState {
  entity: Entity;
  view: SpeakerView;
  seconds: number;
  /** Start times (s) of the voices the playback mode keeps. */
  voices: number[];
  flash: number;
  ring?: MeshStandardMaterial;
  ringMesh?: Object3D;
  woofer?: Object3D;
  wooferCap?: Object3D;
  wooferZ: number;
  capZ: number;
  label: CanvasPlane;
}

const tmp = new Vector3();

export class SpeakerSystem extends createSystem({
  speakers: { required: [Speaker, AudioSource] },
  pressed: { required: [Speaker, Pressed] },
  hovered: { required: [Speaker, Hovered] },
}) {
  private states = new Map<number, SpeakerState>();
  private time = 0;

  init(): void {
    // Replay (third argument) so speakers authored in the scene are set up too.
    this.queries.speakers.subscribe('qualify', (entity) => this.setup(entity), true);
    this.queries.speakers.subscribe('disqualify', (entity) => {
      const state = this.states.get(entity.index);
      state?.label.mesh.removeFromParent();
      this.states.delete(entity.index);
      this.refreshViews();
    });
    this.queries.pressed.subscribe('qualify', (entity) => this.press(entity));
  }

  private setup(entity: Entity): void {
    const config = requireConfig();
    const trackId = entity.getValue(Speaker, 'track') as string;
    const track = config.tracks[trackId];
    if (!track) {
      console.warn(`[media-room] speaker ${entity.index}: no CONFIG.tracks entry "${trackId}"`);
      return;
    }
    // An empty src means "use the synthesized sound"; a file path in the scene wins.
    if (!entity.getValue(AudioSource, 'src')) entity.setValue(AudioSource, 'src', soundUrl(track.sound));
    const mode = String(entity.getValue(AudioSource, 'playbackMode'));
    const object = entity.object3D!;

    let ring: MeshStandardMaterial | undefined;
    let ringMesh: Object3D | undefined;
    let woofer: Object3D | undefined;
    let wooferCap: Object3D | undefined;
    object.traverse((child) => {
      if (child.name === 'ring' && (child as Mesh).isMesh) {
        // Per-speaker material: the asset is shared by every speaker node.
        ring = ((child as Mesh).material as MeshStandardMaterial).clone();
        ring.emissive.setHex(track.color);
        (child as Mesh).material = ring;
        ringMesh = child;
      }
      if (child.name === 'woofer') woofer = child;
      if (child.name === 'woofer-cap') wooferCap = child;
    });

    // Label on the front of the stand, under the cabinet (clear of the screen).
    const label = createCanvasPlane(0.42, 0.24, 760);
    label.mesh.position.set(0, 0.55, 0.06);
    label.mesh.rotation.x = -0.35;
    label.mesh.raycast = () => {};
    object.add(label.mesh);

    const state: SpeakerState = {
      entity,
      seconds: SOUND_SECONDS[track.sound],
      voices: [],
      flash: 0,
      ring,
      ringMesh,
      woofer,
      wooferCap,
      wooferZ: woofer?.position.z ?? 0,
      capZ: wooferCap?.position.z ?? 0,
      label,
      view: {
        slot: 0,
        title: track.title,
        color: track.color,
        mode,
        maxInstances: Number(entity.getValue(AudioSource, 'maxInstances')) || 1,
        voices: 0,
        plays: 0,
        progress: 0,
        event: '',
        eventAge: 99,
      },
    };
    this.states.set(entity.index, state);
    this.refreshViews();
  }

  /** Order speakers left to right and publish them for the layers and panels. */
  private refreshViews(): void {
    const x = (s: SpeakerState) => s.entity.object3D!.getWorldPosition(tmp).x;
    const list = [...this.states.values()].sort((a, b) => x(a) - x(b));
    list.forEach((s, i) => (s.view.slot = i));
    media.speakers = list.map((s) => s.view);
  }

  /** Play a speaker, as a press does. Also used by the debug hook. */
  press(entity: Entity): void {
    const state = this.states.get(entity.index);
    if (!state) return;
    this.prune(state);
    const { view } = state;
    const playing = state.voices.length > 0;
    // The AudioSystem applies the playback mode; mirror it to show what happened.
    switch (view.mode) {
      case 'ignore':
        if (playing) view.event = 'ignored';
        else (state.voices = [this.time]), (view.event = 'playing');
        break;
      case 'overlap':
        state.voices.push(this.time);
        while (state.voices.length > view.maxInstances) state.voices.shift();
        view.event = state.voices.length > 1 ? `voice ${state.voices.length}` : 'playing';
        break;
      case 'fade-restart':
        view.event = playing ? 'crossfaded' : 'playing';
        state.voices = [this.time];
        break;
      default:
        view.event = playing ? 'restarted' : 'playing';
        state.voices = [this.time];
    }
    if (view.event !== 'ignored') view.plays++;
    view.eventAge = 0;
    state.flash = 1;
    media.nowPlaying = view.slot;
    AudioUtils.play(entity);
  }

  stopAll(): void {
    for (const state of this.states.values()) {
      AudioUtils.stop(state.entity);
      state.voices = [];
      state.view.event = 'stopped';
      state.view.eventAge = 0;
    }
  }

  entityForSlot(slot: number): Entity | undefined {
    return [...this.states.values()].find((s) => s.view.slot === slot)?.entity;
  }

  private prune(state: SpeakerState): void {
    state.voices = state.voices.filter((start) => this.time - start < state.seconds);
  }

  update(delta: number): void {
    this.time += delta;
    const hovered = new Set<number>();
    for (const entity of this.queries.hovered.entities) hovered.add(entity.index);
    for (const state of this.states.values()) {
      this.prune(state);
      const { view } = state;
      view.voices = state.voices.length;
      const newest = state.voices[state.voices.length - 1];
      view.progress = newest === undefined ? 0 : Math.min(1, (this.time - newest) / state.seconds);
      view.eventAge += delta;
      state.flash = Math.max(0, state.flash - delta * 2.5);

      const isHovered = hovered.has(state.entity.index);
      const ignoredFlash = view.event === 'ignored' && view.eventAge < 0.6;
      if (state.ring) {
        state.ring.emissive.setHex(ignoredFlash ? 0xff3344 : view.color);
        state.ring.emissiveIntensity = 0.3 + (isHovered ? 0.9 : 0) + (view.voices ? 2 : 0) + state.flash * 4;
        if (state.ringMesh) state.ringMesh.scale.setScalar(1 + state.flash * 0.25 + (view.voices ? 0.06 : 0));
      }
      // Woofer excursion grows with the number of voices.
      const amp = Math.min(3, view.voices) * 0.006;
      const pump = Math.sin(this.time * Math.PI * 2 * 4) * amp;
      if (state.woofer) state.woofer.position.z = state.wooferZ + pump;
      if (state.wooferCap) state.wooferCap.position.z = state.capZ + pump;
      this.drawLabel(state, isHovered);
    }
  }

  private drawLabel(state: SpeakerState, hovered: boolean): void {
    const { view } = state;
    const info = MODE_INFO[view.mode] ?? { name: view.mode.toUpperCase(), help: '' };
    let status = 'Press me';
    if (view.event === 'ignored' && view.eventAge < 1.5) status = 'Ignored: still playing';
    else if (view.voices > 1) status = `Playing ${view.voices} voices`;
    else if (view.voices === 1) status = view.event === 'restarted' || view.event === 'crossfaded' ? `Playing (${view.event})` : 'Playing';
    else if (view.event === 'stopped' && view.eventAge < 1.5) status = 'Stopped';
    const key = `${status}|${hovered}|${view.plays}`;
    state.label.draw(key, (ctx, w, h) => {
      ctx.fillStyle = hovered ? 'rgba(40,36,52,0.95)' : 'rgba(18,16,24,0.9)';
      roundRect(ctx, 4, 4, w - 8, h - 8, 22);
      ctx.fill();
      ctx.strokeStyle = hex(view.color);
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.textAlign = 'center';
      const max = w - 36;
      ctx.fillStyle = '#c9c4d6';
      fitText(ctx, `${view.slot + 1}. ${view.title}`, w / 2, 38, max, 24, 600);
      ctx.fillStyle = hex(view.color);
      fitText(ctx, info.name, w / 2, 86, max, 44, 800);
      ctx.fillStyle = '#e8e4f0';
      fitText(ctx, info.help, w / 2, 118, max, 21, 500);
      ctx.fillStyle = view.event === 'ignored' && status.startsWith('Ignored') ? '#ff6a78' : '#ffffff';
      fitText(ctx, status, w / 2, 156, max, 26, 700);
    });
  }
}
