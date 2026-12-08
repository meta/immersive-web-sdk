/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The film on the screen: a looping procedural short ("night drive") drawn in
 * its own offscreen scene with an orthographic camera. The XRQuadLayer's
 * renderCallback calls render(); in XR the compositor shows it as a sharp
 * quad layer, outside XR IWSDK maps it onto a plane.
 *
 * Replace buildFilm() with your own content (a slideshow, a trailer made of
 * meshes, a VideoTexture on a plane) and keep the HUD (progress, pause).
 */

import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderer,
} from '@iwsdk/core';
import { createCanvasPlane, timecode } from './canvas-plane.js';
import { media, requireConfig } from './state.js';

/** Half width of the film frame in camera units (16:9, height 2). */
const A = 16 / 9;

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** A mountain range: periodic over 2A so it can scroll forever. */
function ridge(base: number, amplitude: number, seed: number, color: number): Mesh {
  const rnd = seeded(seed);
  const waves = [1, 2, 3, 5, 8].map((k) => ({ k, phase: rnd() * Math.PI * 2, amp: amplitude / (1 + k * 0.7) }));
  const shape = new Shape();
  const steps = 120;
  shape.moveTo(-A, -1.2);
  for (let i = 0; i <= steps; i++) {
    const x = -A + (i / steps) * 4 * A;
    let y = base;
    for (const w of waves) y += Math.sin((x / (2 * A)) * Math.PI * 2 * w.k + w.phase) * w.amp;
    shape.lineTo(x, y);
  }
  shape.lineTo(3 * A, -1.2);
  shape.closePath();
  return new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({ color }));
}

export interface Film {
  scene: Scene;
  camera: OrthographicCamera;
  render(renderer: WebGLRenderer): void;
}

export function createFilm(): Film {
  const config = requireConfig();
  const scene = new Scene();
  const camera = new OrthographicCamera(-A, A, 1, -1, 0.1, 10);
  camera.position.z = 5;

  // Sky: a vertex-colored quad whose colors follow dusk -> night -> dawn.
  const skyGeometry = new PlaneGeometry(2 * A, 2);
  const skyColors = new Float32Array(4 * 3);
  skyGeometry.setAttribute('color', new BufferAttribute(skyColors, 3));
  const sky = new Mesh(skyGeometry, new MeshBasicMaterial({ vertexColors: true }));
  sky.position.z = -2;
  scene.add(sky);

  const rnd = seeded(11);
  const starPositions = new Float32Array(160 * 3);
  for (let i = 0; i < 160; i++) {
    starPositions.set([(rnd() * 2 - 1) * A, rnd() * 1 - 0.05, -1.9], i * 3);
  }
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new BufferAttribute(starPositions, 3));
  const starMaterial = new PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, transparent: true });
  scene.add(new Points(starGeometry, starMaterial));

  const moon = new Mesh(new CircleGeometry(0.13, 48), new MeshBasicMaterial({ color: 0xfff1d0 }));
  moon.position.z = -1.8;
  scene.add(moon);

  const ridges = [
    { mesh: ridge(0.05, 0.35, 3, 0x3a2f5c), speed: 0.03, z: -1.5 },
    { mesh: ridge(-0.2, 0.25, 7, 0x271f40), speed: 0.08, z: -1.4 },
    { mesh: ridge(-0.42, 0.12, 13, 0x15112a), speed: 0.2, z: -1.3 },
  ];
  for (const r of ridges) {
    r.mesh.position.z = r.z;
    scene.add(r.mesh);
  }

  // Road with scrolling lane dashes.
  const road = new Mesh(new PlaneGeometry(2 * A, 0.45), new MeshBasicMaterial({ color: 0x0d0c12 }));
  road.position.set(0, -0.78, -1.2);
  scene.add(road);
  const dashes = new Group();
  const dashMaterial = new MeshBasicMaterial({ color: 0xf2c14e });
  for (let i = 0; i < 11; i++) {
    const dash = new Mesh(new PlaneGeometry(0.22, 0.025), dashMaterial);
    dash.position.set(-A + i * 0.4, 0, 0);
    dashes.add(dash);
  }
  dashes.position.set(0, -0.78, -1.1);
  scene.add(dashes);

  // Title cards.
  const card = createCanvasPlane(2.6, 0.6, 400);
  card.mesh.position.set(0, 0.6, -0.5);
  scene.add(card.mesh);

  // HUD: progress bar, timecode, pause symbol.
  const barBack = new Mesh(new PlaneGeometry(2 * A - 0.3, 0.02), new MeshBasicMaterial({ color: 0x444455, transparent: true, opacity: 0.8 }));
  barBack.position.set(0, -0.93, 0);
  scene.add(barBack);
  const bar = new Mesh(new PlaneGeometry(1, 0.02), new MeshBasicMaterial({ color: 0xff5c7a }));
  bar.position.set(0, -0.93, 0.01);
  scene.add(bar);
  const time = createCanvasPlane(0.8, 0.12, 400);
  time.mesh.position.set(A - 0.5, -0.84, 0);
  scene.add(time.mesh);
  const pause = new Group();
  const pauseMaterial = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  for (const x of [-0.08, 0.08]) {
    const p = new Mesh(new PlaneGeometry(0.09, 0.36), pauseMaterial);
    p.position.x = x;
    pause.add(p);
  }
  const pauseBack = new Mesh(new CircleGeometry(0.32, 48), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 }));
  pauseBack.position.z = -0.01;
  pause.add(pauseBack);
  scene.add(pause);

  const dusk = { top: new Color(0x1b2550), bottom: new Color(0xe0784a) };
  const night = { top: new Color(0x05060f), bottom: new Color(0x1b1e3d) };
  const top = new Color();
  const bottom = new Color();
  let last = performance.now();

  return {
    scene,
    camera,
    render(renderer) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const film = media.film;
      if (film.playing) film.time = (film.time + dt) % config.film.seconds;
      const t = film.time;
      const u = t / config.film.seconds;
      // 0 at dusk, 1 at midnight, back to 0 at the loop point.
      const darkness = Math.sin(u * Math.PI);
      top.copy(dusk.top).lerp(night.top, darkness);
      bottom.copy(dusk.bottom).lerp(night.bottom, darkness);
      // PlaneGeometry vertex order: top-left, top-right, bottom-left, bottom-right.
      skyColors.set([top.r, top.g, top.b, top.r, top.g, top.b, bottom.r, bottom.g, bottom.b, bottom.r, bottom.g, bottom.b]);
      skyGeometry.attributes.color.needsUpdate = true;
      starMaterial.opacity = Math.max(0, darkness * 1.2 - 0.2) * (0.8 + 0.2 * Math.sin(t * 3));
      moon.position.set(-A * 0.8 + u * A * 1.6, -0.15 + darkness * 0.45, -1.8);

      for (const r of ridges) r.mesh.position.x = -((t * r.speed) % (2 * A));
      dashes.position.x = -((t * 0.9) % 0.4);

      const cardIndex = Math.floor(t / 6);
      const cardText = config.film.cards[cardIndex] ?? '';
      const cardPhase = (t % 6) / 6;
      const cardAlpha = cardText ? Math.min(1, cardPhase * 4, (1 - cardPhase) * 4) : 0;
      card.draw(cardText, (ctx, w, h) => {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 16;
        ctx.font = cardIndex === 0 ? '800 120px system-ui, sans-serif' : '600 72px system-ui, sans-serif';
        ctx.fillText(cardText, w / 2, h / 2);
      });
      (card.mesh.material as MeshBasicMaterial).opacity = cardAlpha;

      bar.scale.x = Math.max(0.0001, u * (2 * A - 0.3));
      bar.position.x = -(A - 0.15) + bar.scale.x / 2;
      time.draw(`${timecode(t)}|${film.playing}`, (ctx, w, h) => {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 34px system-ui, sans-serif';
        ctx.fillText(`${film.playing ? '' : 'PAUSED  '}${timecode(t)} / ${timecode(config.film.seconds)}`, w - 8, h / 2);
      });
      pause.visible = !film.playing;

      renderer.render(scene, camera);
    },
  };
}
