/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from '@iwsdk/core';

/**
 * Procedural prototypes for the dashboard, built in code so the starter
 * downloads nothing. Each one is registered by id in src/assets.ts and placed
 * by the scene exactly like a glTF. `AssetManager.instantiate` clones the
 * object graph but shares geometry and materials with the prototype, and it
 * does not keep own-method overrides such as `raycast`, so src/app.ts clones
 * the animated materials and disables raycasting on decoration per instance.
 *
 * Mesh names are the contract with src/app.ts:
 * - cards: `card-face`, `card-accent`, `card-icon` (glow), `card-pin`
 *   (pinned marker), `card-deco` (decoration, never a ray target);
 *   `userData.card` holds { id, title, detail }.
 * - widget: `widget-core`, `widget-cage`, `widget-halo`, `widget-dial`.
 * - assistant: `assistant-eye` (glow), `assistant-halo` (decoration).
 */

/** Card content. Edit titles/details/colors here or in src/app.ts (CARDS). */
export interface CardSpec {
  id: string;
  title: string;
  subtitle: string;
  detail: string;
  accent: number;
  surface: number;
  icon: 'tasks' | 'calendar' | 'notes' | 'mail' | 'focus' | 'stats';
}

const CARD_W = 0.29;
const CARD_H = 0.21;
const CARD_BODY_GEOMETRY = new BoxGeometry(CARD_W, CARD_H, 0.025);
const CARD_FACE_GEOMETRY = new PlaneGeometry(CARD_W - 0.026, CARD_H - 0.026);
const CARD_RAIL_GEOMETRY = new BoxGeometry(0.2, 0.01, 0.006);
const CARD_PIN_GEOMETRY = new CircleGeometry(0.011, 20);

/** A plane with canvas-drawn text: card titles read from across the desk. */
function labelPlane(lines: { text: string; size: number; color: string; weight?: number }[], width: number, height: number): Mesh {
  const canvas = document.createElement('canvas');
  const pxPerMeter = 1600;
  canvas.width = Math.round(width * pxPerMeter);
  canvas.height = Math.round(height * pxPerMeter);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let y = 0;
    for (const line of lines) {
      ctx.font = `${line.weight ?? 700} ${line.size}px system-ui, sans-serif`;
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, 0, y);
      y += line.size * 1.25;
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.name = 'card-deco';
  return mesh;
}

/** Small mesh pictogram per card kind, drawn on the card face. */
function cardIcon(kind: CardSpec['icon'], material: MeshStandardMaterial, deco: MeshStandardMaterial): Group {
  const icon = new Group();
  const bar = (w: number, h: number, x: number, y: number, m = deco) => {
    const mesh = new Mesh(new BoxGeometry(w, h, 0.003), m);
    mesh.position.set(x, y, 0);
    mesh.name = m === material ? 'card-icon' : 'card-deco';
    icon.add(mesh);
  };
  const dot = (r: number, x: number, y: number, m = material) => {
    const mesh = new Mesh(new CircleGeometry(r, 16), m);
    mesh.position.set(x, y, 0.002);
    mesh.name = m === material ? 'card-icon' : 'card-deco';
    icon.add(mesh);
  };
  switch (kind) {
    case 'tasks':
      for (let i = 0; i < 3; i++) {
        dot(0.007, -0.03, 0.018 - i * 0.018, i === 0 ? material : deco);
        bar(0.045, 0.005, 0.005, 0.018 - i * 0.018);
      }
      break;
    case 'calendar':
      bar(0.07, 0.012, 0, 0.026, material);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) dot(0.005, -0.026 + c * 0.017, 0.006 - r * 0.016, r === 1 && c === 2 ? material : deco);
      break;
    case 'notes':
      bar(0.06, 0.07, 0, 0.002);
      for (let i = 0; i < 3; i++) bar(0.04, 0.004, -0.004, 0.02 - i * 0.014, material);
      break;
    case 'mail':
      bar(0.07, 0.045, 0, 0.004);
      bar(0.05, 0.004, 0, 0.012, material);
      dot(0.008, 0.032, 0.026);
      break;
    case 'focus': {
      const ring = new Mesh(new TorusGeometry(0.026, 0.004, 8, 40, Math.PI * 1.4), material);
      ring.name = 'card-icon';
      ring.rotation.z = Math.PI / 2;
      icon.add(ring);
      dot(0.006, 0, 0);
      break;
    }
    case 'stats':
      [0.02, 0.04, 0.03, 0.055].forEach((h, i) => bar(0.011, h, -0.027 + i * 0.018, -0.024 + h / 2, i === 3 ? material : deco));
      break;
  }
  return icon;
}

/**
 * One dashboard card: frame, glowing face, accent rail, pictogram and a
 * canvas label. The face, rail and pictogram glow with hover/pinch; the
 * label and frame trim are decoration.
 */
export function dashboardCard(spec: CardSpec): Group {
  const accent = new Color(spec.accent);
  const card = new Group();
  card.name = spec.id;
  card.userData.card = { id: spec.id, title: spec.title, detail: spec.detail };

  const glow = (base: Color) =>
    new MeshStandardMaterial({ color: base, emissive: accent, emissiveIntensity: 0.04, metalness: 0.12, roughness: 0.5 });

  const body = new Mesh(
    CARD_BODY_GEOMETRY,
    new MeshStandardMaterial({ color: 0x10131b, metalness: 0.45, roughness: 0.32 }),
  );
  body.name = 'card-frame';

  const face = new Mesh(CARD_FACE_GEOMETRY, glow(new Color(spec.surface)));
  face.name = 'card-face';
  face.position.z = 0.013;

  const rail = new Mesh(CARD_RAIL_GEOMETRY, glow(accent.clone().multiplyScalar(0.36)));
  rail.name = 'card-accent';
  rail.position.set(0, -0.084, 0.018);

  const iconMaterial = glow(accent.clone().multiplyScalar(0.5));
  const decoMaterial = new MeshStandardMaterial({ color: 0x9aa4b5, roughness: 0.6 });
  const icon = cardIcon(spec.icon, iconMaterial, decoMaterial);
  icon.position.set(0.085, 0.02, 0.016);

  const label = labelPlane(
    [
      { text: spec.title, size: 52, color: '#f7f8fb', weight: 800 },
      { text: spec.subtitle, size: 30, color: '#b9c2d0', weight: 600 },
    ],
    0.15,
    0.07,
  );
  label.position.set(-0.04, 0.03, 0.0145);

  const pin = new Mesh(CARD_PIN_GEOMETRY, new MeshBasicMaterial({ color: accent, transparent: true, opacity: 0 }));
  pin.name = 'card-pin';
  pin.position.set(0.12, 0.082, 0.016);

  card.add(body, face, rail, icon, label, pin);
  return card;
}

/**
 * The focus widget: a chunky cube with a clock dial that the user pulls
 * around by looking (or pointing) at it and pinching. The cage, halo and
 * dial are decoration.
 */
export function focusWidget(): Group {
  const widget = new Group();
  widget.name = 'focus-widget';
  const core = new Mesh(
    new BoxGeometry(0.16, 0.16, 0.16),
    new MeshStandardMaterial({ color: 0xff7a18, emissive: 0xff5a12, emissiveIntensity: 0.08, metalness: 0.4, roughness: 0.28 }),
  );
  core.name = 'widget-core';
  const cage = new LineSegments(
    new EdgesGeometry(new BoxGeometry(0.182, 0.182, 0.182)),
    new LineBasicMaterial({ color: 0xffb36b, transparent: true, opacity: 0.22 }),
  );
  cage.name = 'widget-cage';
  const dial = new Mesh(
    new TorusGeometry(0.045, 0.006, 8, 48),
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
  );
  dial.name = 'widget-dial';
  dial.position.z = 0.081;
  const hand = new Mesh(new BoxGeometry(0.006, 0.036, 0.004), dial.material);
  hand.name = 'widget-dial';
  hand.position.set(0, 0.016, 0.083);
  const halo = new Mesh(
    new TorusGeometry(0.135, 0.006, 8, 64, Math.PI * 1.55),
    new MeshBasicMaterial({ color: 0xffb36b, transparent: true, opacity: 0, depthWrite: false }),
  );
  halo.name = 'widget-halo';
  halo.position.z = 0.11;
  halo.visible = false;
  widget.add(core, cage, dial, hand, halo);
  return widget;
}

/**
 * The desk assistant: a small round bot that turns to face the user. Its
 * front (eyes) is +Z, which is what Object3D.lookAt points at the target.
 */
export function assistantBot(): Group {
  const bot = new Group();
  bot.name = 'assistant-bot';
  const shell = new MeshStandardMaterial({ color: 0xf1f3f7, metalness: 0.1, roughness: 0.35 });
  const base = new Mesh(new CylinderGeometry(0.06, 0.07, 0.03, 32), new MeshStandardMaterial({ color: 0x2a3140, roughness: 0.5 }));
  base.position.y = 0.015;
  const body = new Mesh(new SphereGeometry(0.075, 32, 24), shell);
  body.position.y = 0.11;
  const visor = new Mesh(
    new SphereGeometry(0.062, 32, 16, -Math.PI / 2.4, Math.PI / 1.2, Math.PI / 3.2, Math.PI / 2.8),
    new MeshStandardMaterial({ color: 0x141a26, metalness: 0.3, roughness: 0.2 }),
  );
  visor.position.set(0, 0.11, 0.018);
  const eyeMaterial = new MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x5bc0eb, emissiveIntensity: 0.9 });
  for (const x of [-0.022, 0.022]) {
    const eye = new Mesh(new SphereGeometry(0.011, 16, 12), eyeMaterial);
    eye.name = 'assistant-eye';
    eye.position.set(x, 0.118, 0.074);
    bot.add(eye);
  }
  const antenna = new Mesh(new CylinderGeometry(0.003, 0.003, 0.05, 8), shell);
  antenna.position.y = 0.205;
  const tip = new Mesh(new SphereGeometry(0.01, 12, 8), eyeMaterial);
  tip.name = 'assistant-eye';
  tip.position.y = 0.235;
  // Kept inside the body's footprint so the bot's bounds (what hand
  // sequences and tests aim a fingertip at) match the shell you touch.
  const halo = new Mesh(
    new TorusGeometry(0.066, 0.004, 8, 48),
    new MeshBasicMaterial({ color: 0x5bc0eb, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  halo.name = 'assistant-halo';
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.032;
  bot.add(base, body, visor, antenna, tip, halo);
  bot.traverse((child) => (child.castShadow = true));
  return bot;
}

/**
 * The work desk with its dressing: top, legs, keyboard, mug, plant, lamp and
 * the widget dock. Origin on the floor under the desk center, front edge
 * toward +Z. Pure decoration: nothing on it is a ray or poke target.
 */
export function workDesk(width = 1.6, depth = 0.7, height = 0.74): Group {
  const desk = new Group();
  desk.name = 'work-desk';
  const wood = new MeshStandardMaterial({ color: 0xb08a63, roughness: 0.65 });
  const metal = new MeshStandardMaterial({ color: 0x2b303b, metalness: 0.6, roughness: 0.35 });
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    desk.add(mesh);
    return mesh;
  };
  add(new Mesh(new BoxGeometry(width, 0.04, depth), wood), 0, height - 0.02, 0);
  for (const x of [-1, 1]) {
    add(new Mesh(new BoxGeometry(0.05, height - 0.04, depth - 0.1), metal), (x * (width - 0.12)) / 2, (height - 0.04) / 2, 0);
  }
  add(new Mesh(new BoxGeometry(width - 0.2, 0.05, 0.03), metal), 0, height - 0.07, -depth / 2 + 0.06);
  // Keyboard and trackpad.
  add(new Mesh(new BoxGeometry(0.42, 0.015, 0.13), new MeshStandardMaterial({ color: 0x1d222c, roughness: 0.5 })), 0, height + 0.0075, 0.12);
  add(new Mesh(new BoxGeometry(0.12, 0.008, 0.1), new MeshStandardMaterial({ color: 0x3a4150, roughness: 0.4 })), 0.3, height + 0.004, 0.12);
  // Mug.
  const mug = add(new Mesh(new CylinderGeometry(0.035, 0.032, 0.09, 24), new MeshStandardMaterial({ color: 0x5bc0eb, roughness: 0.4 })), -0.62, height + 0.045, 0.05);
  const handle = new Mesh(new TorusGeometry(0.022, 0.006, 8, 16), mug.material);
  handle.position.set(0.04, 0, 0);
  mug.add(handle);
  // Plant.
  add(new Mesh(new CylinderGeometry(0.06, 0.045, 0.1, 24), new MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.8 })), -0.66, height + 0.05, -0.22);
  const leaves = new MeshStandardMaterial({ color: 0x4f8a4b, roughness: 0.7, flatShading: true });
  [
    [0, 0.16, 0, 0.07],
    [0.04, 0.2, 0.02, 0.05],
    [-0.04, 0.22, -0.01, 0.05],
  ].forEach(([x, y, z, r]) => add(new Mesh(new IcosahedronGeometry(r, 0), leaves), -0.66 + x, height + y, -0.22 + z));
  // Lamp.
  add(new Mesh(new CylinderGeometry(0.06, 0.07, 0.015, 24), metal), -0.36, height + 0.008, -0.24);
  const arm = add(new Mesh(new CylinderGeometry(0.008, 0.008, 0.36, 8), metal), -0.36, height + 0.18, -0.24);
  arm.rotation.z = 0.25;
  const shade = add(
    new Mesh(new CylinderGeometry(0.03, 0.07, 0.08, 24, 1, true), new MeshStandardMaterial({ color: 0xfde74c, emissive: 0xfde74c, emissiveIntensity: 0.5, side: DoubleSide })),
    -0.41,
    height + 0.36,
    -0.24,
  );
  shade.rotation.z = 0.5;
  // Widget dock: a pad with a glowing ring on the right of the desk.
  add(new Mesh(new CylinderGeometry(0.12, 0.14, 0.03, 48), metal), 0.55, height + 0.015, -0.12);
  const ring = new Mesh(
    new TorusGeometry(0.115, 0.006, 8, 64),
    new MeshBasicMaterial({ color: 0x5bc0eb, transparent: true, opacity: 0.45 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0.55, height + 0.032, -0.12);
  desk.add(ring);
  return desk;
}

/**
 * A quiet frame behind the card wall: a low arch and two posts, so the cards
 * read as one board. Decoration only.
 */
export function cardBoard(): Group {
  const board = new Group();
  board.name = 'card-board';
  const line = new MeshBasicMaterial({ color: 0x2d7ff9, transparent: true, opacity: 0.24, depthWrite: false });
  const arch = new Mesh(new TorusGeometry(0.56, 0.007, 8, 72, Math.PI), line);
  arch.position.set(0, 0.34, 0);
  const post = new BoxGeometry(0.014, 0.6, 0.014);
  for (const x of [-0.56, 0.56]) {
    const p = new Mesh(post, line);
    p.position.set(x, 0.04, 0);
    board.add(p);
  }
  board.add(arch);
  return board;
}
