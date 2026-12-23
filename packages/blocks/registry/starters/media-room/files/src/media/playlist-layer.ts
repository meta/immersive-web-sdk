/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The curved "now playing / playlist" panel: an offscreen scene rendered into
 * an XRCylinderLayer. A spinning record and a level meter are meshes; the
 * text (now playing, the four speakers with their modes and state, the film)
 * is a canvas repainted only when something it shows changes.
 */

import {
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderer,
} from '@iwsdk/core';
import { createCanvasPlane, roundRect, timecode } from './canvas-plane.js';
import { hex, media, MODE_INFO, requireConfig } from './state.js';

/** Width / height of the panel; keep in sync with the layer's aspectRatio. */
export const PLAYLIST_ASPECT = 2.4;

export interface Playlist {
  render(renderer: WebGLRenderer): void;
}

function roundedShape(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function createPlaylist(): Playlist & { scene: Scene } {
  const config = requireConfig();
  const W = PLAYLIST_ASPECT;
  const H = 1;
  const scene = new Scene();
  const camera = new OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 0.1, 10);
  camera.position.z = 5;

  // Rounded backdrop; outside it the layer stays transparent.
  const back = new Mesh(
    new ShapeGeometry(roundedShape(W - 0.02, H - 0.02, 0.08)),
    new MeshBasicMaterial({ color: 0x14121b, transparent: true, opacity: 0.92 }),
  );
  back.position.z = -1;
  scene.add(back);

  // Record: grooves, a label tinted with the playing track, a spindle.
  const record = new Group();
  record.add(new Mesh(new CircleGeometry(0.27, 64), new MeshBasicMaterial({ color: 0x08080a })));
  for (let r = 0.12; r < 0.26; r += 0.025) {
    const groove = new Mesh(new RingGeometry(r, r + 0.004, 64), new MeshBasicMaterial({ color: 0x1f1f26 }));
    groove.position.z = 0.001;
    record.add(groove);
  }
  const labelMaterial = new MeshBasicMaterial({ color: 0x555566 });
  const recordLabel = new Mesh(new CircleGeometry(0.09, 48), labelMaterial);
  recordLabel.position.z = 0.002;
  record.add(recordLabel);
  // An off-centre mark makes the spin visible.
  const mark = new Mesh(new PlaneGeometry(0.02, 0.07), new MeshBasicMaterial({ color: 0xffffff }));
  mark.position.set(0, 0.05, 0.003);
  record.add(mark);
  record.position.set(-0.86, 0.14, 0);
  scene.add(record);

  // Level meter bars.
  const bars: Mesh[] = [];
  const barMaterial = new MeshBasicMaterial({ color: 0xffffff });
  for (let i = 0; i < 14; i++) {
    const bar = new Mesh(new PlaneGeometry(0.026, 1), barMaterial);
    bar.position.set(0.66 + i * 0.037, 0, 0);
    scene.add(bar);
    bars.push(bar);
  }
  const meterBase = -0.04;

  const text = createCanvasPlane(W, H, 560);
  text.mesh.position.z = -0.5;
  scene.add(text.mesh);

  const color = new Color();
  let last = performance.now();
  let clock = 0;

  return {
    scene,
    render(renderer) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      clock += dt;

      const speakers = media.speakers;
      const current = speakers[media.nowPlaying];
      const activeVoices = speakers.reduce((n, s) => n + s.voices, 0);
      const anyPlaying = activeVoices > 0;
      record.rotation.z -= dt * (anyPlaying ? 3.5 : 0.4);
      labelMaterial.color.setHex(current ? current.color : 0x555566);

      color.setHex(current ? current.color : 0x777788);
      barMaterial.color.copy(color);
      bars.forEach((bar, i) => {
        // A fake spectrum: louder with more voices, falling off to the right.
        const level = anyPlaying
          ? (0.25 + 0.75 * Math.abs(Math.sin(clock * (5 + i * 1.3) + i * 1.7))) * Math.min(1, 0.45 + activeVoices * 0.2) * (1 - i * 0.035)
          : 0.03;
        const height = Math.max(0.01, level * 0.36);
        bar.scale.y = height;
        bar.position.y = meterBase + height / 2;
      });

      // Repaint text only when what it shows changes (progress in 2% steps).
      const film = media.film;
      const rows = speakers.map((s) => `${s.voices}${s.event}${s.eventAge < 1.5}${s.plays}`).join(',');
      const key = `${media.nowPlaying}|${current ? Math.round(current.progress * 50) : 0}|${rows}|${Math.floor(film.time)}|${film.playing}`;
      text.draw(key, (ctx, w, h) => {
        const px = w / W;
        const X = (x: number) => (x + W / 2) * px;
        const Y = (y: number) => (H / 2 - y) * px;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f5c84c';
        ctx.font = `700 ${0.045 * px}px system-ui, sans-serif`;
        ctx.fillText('NOW PLAYING', X(-0.5), Y(0.34));
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${0.085 * px}px system-ui, sans-serif`;
        ctx.fillText(current ? current.title : 'Press a speaker', X(-0.5), Y(0.23));
        ctx.fillStyle = '#c9c4d6';
        ctx.font = `500 ${0.045 * px}px system-ui, sans-serif`;
        const mode = current ? (MODE_INFO[current.mode]?.name ?? current.mode) : '';
        ctx.fillText(
          current ? `Speaker ${current.slot + 1}   playbackMode: ${mode}` : 'Each speaker uses a different playbackMode',
          X(-0.5),
          Y(0.15),
        );
        // Progress of the newest voice.
        ctx.fillStyle = '#3a3646';
        roundRect(ctx, X(-0.5), Y(0.09), 1.05 * px, 0.022 * px, 0.011 * px);
        ctx.fill();
        if (current && current.voices > 0) {
          ctx.fillStyle = hex(current.color);
          roundRect(ctx, X(-0.5), Y(0.09), Math.max(0.022, 1.05 * current.progress) * px, 0.022 * px, 0.011 * px);
          ctx.fill();
        }

        // Playlist rows.
        ctx.font = `600 ${0.042 * px}px system-ui, sans-serif`;
        speakers.forEach((s, i) => {
          const y = -0.15 - i * 0.075;
          if (i === media.nowPlaying) {
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            roundRect(ctx, X(-1.1), Y(y + 0.05), 2.2 * px, 0.07 * px, 0.02 * px);
            ctx.fill();
          }
          ctx.fillStyle = hex(s.color);
          ctx.beginPath();
          ctx.arc(X(-1.06), Y(y + 0.014), 0.016 * px, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'left';
          ctx.fillText(`${i + 1}  ${s.title}`, X(-1.0), Y(y));
          ctx.fillStyle = hex(s.color);
          ctx.fillText(MODE_INFO[s.mode]?.name ?? s.mode, X(-0.3), Y(y));
          let state = s.plays ? `${s.plays} play${s.plays === 1 ? '' : 's'}` : 'ready';
          if (s.event === 'ignored' && s.eventAge < 1.5) state = 'press ignored';
          else if (s.voices > 1) state = `${s.voices} voices`;
          else if (s.voices === 1) state = 'playing';
          ctx.fillStyle = s.event === 'ignored' && s.eventAge < 1.5 ? '#ff6a78' : '#c9c4d6';
          ctx.textAlign = 'right';
          ctx.fillText(state, X(1.1), Y(y));
        });
        ctx.textAlign = 'left';
        ctx.fillStyle = '#8f89a3';
        ctx.font = `500 ${0.038 * px}px system-ui, sans-serif`;
        ctx.fillText(
          `Screen: ${config.film.title}   ${timecode(film.time)} / ${timecode(config.film.seconds)}   ${film.playing ? 'playing' : 'paused'}`,
          X(-1.0),
          Y(-0.46),
        );
      });

      renderer.render(scene, camera);
    },
  };
}
