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
import { type CanvasPlane, createCanvasPlane, disposeTree, fitText, roundRect } from './canvas-plane.js';
import { Speaker, SpeakerPlayback } from './components.js';
import { hex, media, MODE_INFO, requireConfig, type SpeakerView } from './state.js';
import { SOUND_SECONDS, soundUrl } from './synth.js';

/** Plain data in the SpeakerPlayback component, so a reloaded system carries on with it. */
interface Playback {
  view: SpeakerView;
  /** Seconds since each voice the playback mode keeps started. */
  voices: number[];
  flash: number;
}

interface SpeakerState {
  entity: Entity;
  playback: Playback;
  seconds: number;
  ring?: MeshStandardMaterial;
  ringMesh?: Object3D;
  woofer?: Object3D;
  wooferCap?: Object3D;
  wooferZ: number;
  capZ: number;
  label: CanvasPlane;
  /** Take the label off and put the shared parts back as they were. */
  release(): void;
}

const tmp = new Vector3();

export class SpeakerSystem extends createSystem({
  speakers: { required: [Speaker, AudioSource] },
  pressed: { required: [Speaker, Pressed] },
}) {
  private states = new Map<number, SpeakerState>();

  init(): void {
    this.cleanupFuncs.push(
      // Replay (third argument) so speakers authored in the scene are set up too.
      this.queries.speakers.subscribe('qualify', (entity) => this.setup(entity), true),
      this.queries.speakers.subscribe('disqualify', (entity) => {
        this.states.get(entity.index)?.release();
        this.states.delete(entity.index);
        this.refreshViews();
      }),
      this.queries.pressed.subscribe('qualify', (entity) => this.press(entity)),
      () => this.states.forEach((state) => state.release()),
    );
    for (const state of this.states.values()) this.draw(state);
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
    let sharedRing: MeshStandardMaterial | undefined;
    let ringMesh: Mesh | undefined;
    let woofer: Object3D | undefined;
    let wooferCap: Object3D | undefined;
    object.traverse((child) => {
      if (child.name === 'ring' && (child as Mesh).isMesh) {
        // Per-speaker material: the asset is shared by every speaker node.
        ringMesh = child as Mesh;
        sharedRing = ringMesh.material as MeshStandardMaterial;
        ring = sharedRing.clone();
        ring.emissive.setHex(track.color);
        ringMesh.material = ring;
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

    if (!entity.hasComponent(SpeakerPlayback)) {
      const playback: Playback = {
        voices: [],
        flash: 0,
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
      entity.addComponent(SpeakerPlayback, { state: playback });
    }
    const wooferZ = woofer?.position.z ?? 0;
    const capZ = wooferCap?.position.z ?? 0;
    const state: SpeakerState = {
      entity,
      playback: entity.getValue(SpeakerPlayback, 'state') as Playback,
      seconds: SOUND_SECONDS[track.sound],
      ring,
      ringMesh,
      woofer,
      wooferCap,
      wooferZ,
      capZ,
      label,
      release: () => {
        label.mesh.removeFromParent();
        disposeTree(label.mesh);
        if (ringMesh && sharedRing) ringMesh.material = sharedRing;
        ring?.dispose();
        if (woofer) woofer.position.z = wooferZ;
        if (wooferCap) wooferCap.position.z = capZ;
      },
    };
    this.states.set(entity.index, state);
    this.refreshViews();
  }

  /** Order speakers left to right and publish them for the layers and panels. */
  private refreshViews(): void {
    const x = (s: SpeakerState) => s.entity.object3D!.getWorldPosition(tmp).x;
    const list = [...this.states.values()].sort((a, b) => x(a) - x(b));
    list.forEach((s, i) => (s.playback.view.slot = i));
    media.speakers = list.map((s) => s.playback.view);
  }

  /** Play a speaker, as a press does. Also used by the debug hook. */
  press(entity: Entity): void {
    const state = this.states.get(entity.index);
    if (!state) return;
    this.prune(state);
    const { playback } = state;
    const { view } = playback;
    const playing = playback.voices.length > 0;
    // The AudioSystem applies the playback mode; mirror it to show what happened.
    switch (view.mode) {
      case 'ignore':
        if (playing) view.event = 'ignored';
        else (playback.voices = [0]), (view.event = 'playing');
        break;
      case 'overlap':
        playback.voices.push(0);
        while (playback.voices.length > view.maxInstances) playback.voices.shift();
        view.event = playback.voices.length > 1 ? `voice ${playback.voices.length}` : 'playing';
        break;
      case 'fade-restart':
        view.event = playing ? 'crossfaded' : 'playing';
        playback.voices = [0];
        break;
      default:
        view.event = playing ? 'restarted' : 'playing';
        playback.voices = [0];
    }
    if (view.event !== 'ignored') view.plays++;
    view.eventAge = 0;
    playback.flash = 1;
    media.nowPlaying = view.slot;
    AudioUtils.play(entity);
  }

  stopAll(): void {
    for (const state of this.states.values()) {
      AudioUtils.stop(state.entity);
      state.playback.voices = [];
      state.playback.view.event = 'stopped';
      state.playback.view.eventAge = 0;
    }
  }

  entityForSlot(slot: number): Entity | undefined {
    return [...this.states.values()].find((s) => s.playback.view.slot === slot)?.entity;
  }

  private prune(state: SpeakerState): void {
    state.playback.voices = state.playback.voices.filter((age) => age < state.seconds);
  }

  update(delta: number): void {
    for (const state of this.states.values()) {
      const { playback } = state;
      const { view } = playback;
      playback.voices = playback.voices.map((age) => age + delta);
      this.prune(state);
      view.voices = playback.voices.length;
      const newest = playback.voices[playback.voices.length - 1];
      view.progress = newest === undefined ? 0 : Math.min(1, newest / state.seconds);
      view.eventAge += delta;
      playback.flash = Math.max(0, playback.flash - delta * 2.5);
      this.draw(state);
    }
  }

  private draw(state: SpeakerState): void {
    const { view, flash } = state.playback;
    const isHovered = state.entity.hasComponent(Hovered);
    const ignoredFlash = view.event === 'ignored' && view.eventAge < 0.6;
    if (state.ring) {
      state.ring.emissive.setHex(ignoredFlash ? 0xff3344 : view.color);
      state.ring.emissiveIntensity = 0.3 + (isHovered ? 0.9 : 0) + (view.voices ? 2 : 0) + flash * 4;
      if (state.ringMesh) state.ringMesh.scale.setScalar(1 + flash * 0.25 + (view.voices ? 0.06 : 0));
    }
    // Woofer excursion grows with the number of voices.
    const amp = Math.min(3, view.voices) * 0.006;
    const pump = Math.sin(view.eventAge * Math.PI * 2 * 4) * amp;
    if (state.woofer) state.woofer.position.z = state.wooferZ + pump;
    if (state.wooferCap) state.wooferCap.position.z = state.capZ + pump;
    this.drawLabel(state, isHovered);
  }

  private drawLabel(state: SpeakerState, hovered: boolean): void {
    const { view } = state.playback;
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
