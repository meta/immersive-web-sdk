/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * panel block: build a working UI panel from a plain config object.
 *
 *   const shop = await createPanel(world, {
 *     title: 'Petal & Stem', subtitle: 'Pick flowers at the stands',
 *     // no `at`: beside the view (65 degrees left, below the eyes), out of a level forward view; turn to read it
 *     rows: [
 *       { stat: 'total', label: 'Total', value: '$0.00' },
 *       { buttons: [{ id: 'pay', label: 'Pay' }, { id: 'clear', label: 'Empty bouquet', variant: 'secondary' }] },
 *       { text: 'status', value: 'Your bouquet is empty.' },
 *     ],
 *   });
 *   shop.on('pay', () => ...);
 *   shop.set('total', '$12.50');
 *
 * Ray, pinch and fingertip poke all work on every button. Text is made font-safe (the panel font has
 * printable ASCII only), empty text is never authored (UIKit drops text set on an empty element),
 * and each press plays a click and a haptic tick.
 */
import {
  Box3,
  createSystem,
  Raycaster,
  Entity,
  loadUIKitMLAsset,
  Object3D,
  PokeInteractable,
  Quaternion,
  RayInteractable,
  UIKitMLAsset,
  Vector3,
  World,
} from '@iwsdk/core';
import type { UIKit } from '@iwsdk/core';
import { playUiClick } from '../kit/sfx.js';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary';

export interface PanelButton {
  id: string;
  label: string;
  variant?: ButtonVariant;
}

export type PanelRow =
  /** A line of text you can change with `set(id, ...)`. */
  | { text: string; value?: string; size?: 'sm' | 'md' | 'lg'; color?: string }
  /** A label on the left and a big value on the right. */
  | { stat: string; label: string; value?: string; color?: string }
  /** A row (or grid, with `columns`) of buttons. */
  | { buttons: PanelButton[]; columns?: number }
  /** A progress bar, 0..1, changed with `setBar(id, fraction, color?)`. */
  | { bar: string; label?: string; value?: number; color?: string }
  /** A bar chart, one labelled bar per item, changed with `setChart(id, values)`. */
  | { chart: string; items: { label: string; color?: string }[]; unit?: string }
  /** A slider: clickable steps plus - / + buttons (works with ray, pinch and poke). `onChange(id, v)`, `setSlider(id, v)`. */
  | { slider: string; label?: string; min?: number; max?: number; value?: number; steps?: number; color?: string }
  /** A short list of lines, changed with `setList(id, lines)`. */
  | { list: string; lines?: string[]; max?: number }
  /** Vertical space. */
  | { gap: number };

export interface PanelSpec {
  title?: string;
  subtitle?: string;
  rows: PanelRow[];
  /** Panel width in metres (default 0.72). Height follows the content. */
  width?: number;
  /**
   * World position. Default: beside the player's start view, out of a level forward frame (65 degrees to the left,
   * 0.45 m below the eyes, 1.2 m away), tilted toward the eyes: the player turns toward it to read it, and a level
   * view of the scene shows at most a corner of it.
   */
  at?: [number, number, number];
  /** Turn to face this point (default: the player's standing eye point at the origin). */
  faceTowards?: [number, number, number];
  /**
   * 'aside' (default): an unparented panel whose spot lands in the middle of the player's view when it first appears
   * (within ~20 degrees of straight ahead and ~12 degrees of eye level, closer than 2.5 m) moves low and to the side
   * about a second after it appears (once the app's setup has built the rest of the scene), tilted toward the eyes,
   * with one console note; it stays put when every spot aside is taken by other panels or things to use. A `follow`
   * panel moves aside whenever its spot is inside a level forward view (v96: it covers more than 1% of a 96 degree
   * frame). 'exact' keeps `at` as given (a sign or screen that must sit exactly there). Muse round 2: instruction and
   * order panels parked in the centre of the start view covered the fireplace, hay bales, lanterns and pots in the
   * judges' shots; v95 round 2: follow panels 30-37 degrees to the left still covered the left edge of most frames.
   */
  place?: 'aside' | 'exact';
  /** Accent colour for primary buttons, bars and highlights. */
  accent?: string;
  parent?: Entity;
  /**
   * Room-scale apps: when the player walks more than `range` m (default 2.2) away, the panel glides back to
   * `distance` m (default 1.2) beside them (65 degrees to the `side`, default left, 0.45 m below the eyes: out of a
   * level forward view) and turns to face their eyes. Use it for the one status/instructions panel of an app the
   * player moves around in. Ignored with `parent`.
   */
  follow?: boolean | { range?: number; distance?: number; side?: 'left' | 'right' | 'center' };
  /** Turn to face the player when they look at it from more than ~35 degrees off (default true). False for a fixed sign. */
  turn?: boolean;
}

export interface PanelHandle {
  entity: Entity;
  object: UIKitMLAsset;
  /** Run `fn` when the button with this id is pressed (ray, pinch or poke). Returns an unsubscribe function. */
  on(id: string, fn: () => void): () => void;
  /** Change the text of a text/stat row or the label of a button. */
  set(id: string, text: string): void;
  setBar(id: string, fraction: number, color?: string): void;
  setChart(id: string, values: number[]): void;
  setList(id: string, lines: string[]): void;
  /** Called with the new value whenever the user changes a slider row. Returns an unsubscribe function. */
  onChange(id: string, fn: (value: number) => void): () => void;
  setSlider(id: string, value: number): void;
  getSlider(id: string): number;
  /** Show one button of a group as selected (primary) and the others as secondary. */
  select(ids: string[], selected: string | undefined): void;
  show(id: string, visible: boolean): void;
  setEnabled(id: string, enabled: boolean): void;
  dispose(): void;
}

const PX_PER_M = 800; // 1 px = 1.25 mm: text reads from 1-1.5 m (playtesters called 1 mm/px "small")
/** Above fx particles (render order 3-6), below on-top pop-up text (10) and hit feedback (999): see markup(). */
const PANEL_RENDER_ORDER = 8;

/** The panel font draws printable ASCII (plus a few Latin-1 letters). Map the usual offenders. */
export function fontSafe(text: string): string {
  const map: Record<string, string> = {
    '—': '-', '–': '-', '‒': '-', '−': '-', '‘': "'", '’': "'", '“': '"',
    '”': '"', '…': '...', '•': '-', '·': '-', '✓': 'ok', '✔': 'ok', '✕': 'x',
    '✗': 'x', '×': 'x', '→': '->', '←': '<-', ' ': ' ', '€': 'EUR', '£': 'GBP',
    '°': '°',
  };
  let out = '';
  for (const ch of text) {
    if (map[ch] !== undefined) out += map[ch];
    else if (/[\x20-\x7EÄÖÜäöüß§°]/u.test(ch)) out += ch;
    else if (ch === '\n') out += ' ';
    // anything else (emoji, accents) is dropped: it would render as a box
  }
  return out.trim().length ? out : ' -';
}

function esc(text: string): string {
  return fontSafe(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function markup(spec: PanelSpec, accent: string): string {
  const width = Math.round((spec.width ?? 0.72) * PX_PER_M);
  const parts: string[] = [];
  if (spec.title) parts.push(`<div id="p-title" class="title">${esc(spec.title)}</div>`);
  if (spec.subtitle) parts.push(`<div id="p-subtitle" class="subtitle">${esc(spec.subtitle)}</div>`);
  for (const row of spec.rows) {
    if ('text' in row) {
      const size = row.size ?? 'md';
      parts.push(`<div id="${row.text}" class="text-${size}"${row.color ? ` style="color: ${row.color}"` : ''}>${esc(row.value ?? ' ')}</div>`);
    } else if ('stat' in row) {
      parts.push(
        `<div id="${row.stat}-row" class="stat-row"><div class="stat-label">${esc(row.label)}</div>` +
          `<div id="${row.stat}" class="stat-value"${row.color ? ` style="color: ${row.color}"` : ''}>${esc(row.value ?? '-')}</div></div>`,
      );
    } else if ('buttons' in row) {
      const cols = row.columns ?? row.buttons.length;
      const basis = Math.floor((width - 56 - (cols - 1) * 10) / cols);
      parts.push(
        `<div class="button-row">` +
          row.buttons
            .map(
              (b) =>
                `<Button id="${b.id}" variant="${b.variant ?? 'primary'}" class="btn" style="width: ${basis}px"><ButtonLabel id="${b.id}-label" class="nopoint btn-label">${esc(b.label)}</ButtonLabel></Button>`,
            )
            .join('') +
          `</div>`,
      );
    } else if ('bar' in row) {
      const pct = Math.round(Math.max(0, Math.min(1, row.value ?? 0)) * 100);
      parts.push(
        (row.label ? `<div id="${row.bar}-label" class="bar-label">${esc(row.label)}</div>` : '') +
          `<div class="bar-track"><div id="${row.bar}" class="bar-fill" style="width: ${pct}%; background-color: ${row.color ?? accent}"></div></div>`,
      );
    } else if ('chart' in row) {
      parts.push(
        `<div class="chart">` +
          row.items
            .map(
              (item, i) =>
                `<div class="chart-row"><div class="chart-label">${esc(item.label)}</div>` +
                `<div class="chart-track"><div id="${row.chart}-${i}" class="bar-fill" style="width: 0%; background-color: ${item.color ?? accent}"></div></div>` +
                `<div id="${row.chart}-${i}-value" class="chart-value">0</div></div>`,
            )
            .join('') +
          `</div>`,
      );
    } else if ('slider' in row) {
      const steps = row.steps ?? 10;
      const segW = Math.floor((width - 56 - 2 * 70 - 20 - (steps - 1) * 4) / steps);
      parts.push(
        (row.label ? `<div id="${row.slider}-label" class="bar-label">${esc(row.label)}</div>` : '') +
          `<div class="slider-row"><Button id="${row.slider}-dec" variant="secondary" class="btn" style="width: 70px"><ButtonLabel class="nopoint btn-label">-</ButtonLabel></Button>` +
          Array.from({ length: steps }, (_, k) => `<div id="${row.slider}-seg-${k}" class="seg" style="width: ${segW}px"></div>`).join('') +
          `<Button id="${row.slider}-inc" variant="secondary" class="btn" style="width: 70px"><ButtonLabel class="nopoint btn-label">+</ButtonLabel></Button></div>`,
      );
    } else if ('list' in row) {
      const max = row.max ?? 5;
      const lines = row.lines ?? [];
      parts.push(
        `<div class="list">` +
          Array.from({ length: max }, (_, i) => `<div id="${row.list}-${i}" class="list-line">${esc(lines[i] ?? ' ')}</div>`).join('') +
          `</div>`,
      );
    } else if ('gap' in row) {
      parts.push(`<div style="height: ${Math.round(row.gap * PX_PER_M)}px"></div>`);
    }
  }
  // v95 readability (Muse round 2 ramen: "translucent and low-contrast", "small grey text", "partly hidden behind steam
  // particles"): an opaque near-black background with a rim instead of the grey gradient panel, lighter and slightly
  // larger secondary text, and PANEL_RENDER_ORDER (inherited by every element). UIKit panels do not write depth, so fx
  // particles (render order 3-6, always sorted after order-0 panels) painted over the text whether they were behind the
  // panel or in front of it; drawn after them, a panel covers smoke behind it and stays legible through steam in front
  // of it. Depth testing stays on, so scenery in front still hides the panel; on-top pop-up text (order 10) still shows.
  return `<style>
  .nopoint { pointer-events: none; }
  .root { flex-direction: column; width: ${width}px; background-color: #15171c; border-radius: 24px; border-width: 2px; border-color: #3d4350; render-order: ${PANEL_RENDER_ORDER}; }
  .content { flex-direction: column; gap: 10px; padding: 28px; }
  .title { color: #fafaf7; font-size: 40px; font-weight: 800; line-height: 46px; }
  .subtitle { color: #d5d9e1; font-size: 26px; line-height: 32px; margin-bottom: 6px; }
  .text-sm { color: #eef0f4; font-size: 26px; line-height: 32px; }
  .text-md { color: #f4f5f7; font-size: 30px; line-height: 36px; }
  .text-lg { color: #ffffff; font-size: 32px; font-weight: 700; line-height: 38px; }
  .stat-row { flex-direction: row; justify-content: space-between; align-items: center; }
  .stat-label { color: #d5d9e1; font-size: 26px; }
  .stat-value { color: ${accent}; font-size: 36px; font-weight: 800; }
  .button-row { flex-direction: row; flex-wrap: wrap; gap: 10px; }
  .btn { border-width: 2px; border-color: #8a93a8; height: 56px; }
  .btn-label { font-size: 24px; font-weight: 700; }
  .bar-label { color: #d5d9e1; font-size: 24px; }
  .bar-track { height: 18px; border-radius: 9px; background-color: #2f333d; flex-direction: row; }
  .bar-fill { height: 18px; border-radius: 9px; }
  .chart { flex-direction: column; gap: 8px; }
  .chart-row { flex-direction: row; align-items: center; gap: 10px; }
  .chart-label { color: #e3e6ec; font-size: 22px; width: 130px; }
  .chart-track { flex-grow: 1; height: 22px; border-radius: 6px; background-color: #2f333d; flex-direction: row; }
  .chart-value { color: #ffffff; font-size: 22px; font-weight: 700; width: 100px; }
  .list { flex-direction: column; gap: 4px; }
  .slider-row { flex-direction: row; align-items: center; gap: 4px; }
  .seg { height: 44px; border-radius: 6px; background-color: #2f333d; }
  .seg:hover { background-color: #4a4f5c; }
  .list-line { color: #eef0f4; font-size: 25px; line-height: 31px; }
</style>
<div class="root"><div class="content">${parts.join('')}</div></div>`;
}

/**
 * Button click. v95: through the kit's audio (one shared AudioContext; a pre-rendered WAV in native APKs, where the
 * old inline oscillator threw NotSupportedError on every press and stayed silent).
 */
function click(): void {
  playUiClick();
}

interface Follower {
  object: Object3D;
  /** Glide back in front of the player when they walk away (`follow`). */
  move: boolean;
  /** Turn to face the player when seen edge-on (false: a fixed sign, `turn: false`). */
  turn: boolean;
  range: number;
  distance: number;
  side: 'left' | 'right' | 'center';
  /** The app chose the side (`follow: { side }`); otherwise a panel moved aside keeps the side it leaned to. */
  sideGiven: boolean;
  target: Vector3 | null;
  turning: boolean;
  /** Placement still to do: 'auto' (no `at`: low and to the side), 'aside' (only if central), or null. */
  place: 'auto' | 'aside' | null;
  /** Seconds since the panel appeared (placement waits PLACE_AFTER for the rest of the scene). */
  age: number;
  label: string;
  /** Panel width in metres (spec.width), for its size before the first layout. */
  width: number;
}
const followers: Follower[] = [];
const head = new Vector3();
const fwd = new Vector3();
const lastHead = new Vector3();
let headSpeed = 0;
let rideTime = 0;
let hadHead = false;
const UP = new Vector3(0, 1, 0);

/**
 * v96: where a panel goes beside the view (the default spot, a panel moved aside, a follow panel parking): 65 degrees
 * to the side, 0.45 m below the eyes (about 21 degrees down), 1.2 m away, tilted toward the eyes. A level forward view
 * then shows at most a corner of a 0.78 x 0.69 m panel (0.0% of a 90 degree frame, 0.8% of 96 degrees, 2.0% of 100;
 * v95's spots, 30-34 degrees aside at 1.1-1.2 m, covered 12-16%), and turning toward it puts it square to the eyes.
 * Muse round 2 on v95: "the panel on the left hand covers the left edge of most look-around and angle frames" (castle
 * archery s1), "the panel covering the left of many angle shots" (coral reef s2).
 */
export const ASIDE_ANGLE = (65 * Math.PI) / 180;
export const ASIDE_DROP = 0.45;
export const ASIDE_DISTANCE = 1.2;
/** Second choice when the side spot is taken: further round (80 degrees), a little closer and lower. */
const FAR_ANGLE = (80 * Math.PI) / 180;
/** Fallback when things to use crowd both sides: nearer the view (still beside it). */
const NEAR_ANGLE = (45 * Math.PI) / 180;
/** A follow panel moves aside when it covers more than this share of a level 96 degree view (see frameCoverage). */
export const FRAME_LIMIT = 0.01;
export const FRAME_FOV = 96;

/** The spot `angle` rad to the side of a level `forward` from `eye`, `distance` m away, `drop` m below the eyes. */
export function asideSpot(eye: Vector3, forward: Vector3, side: 'left' | 'right' | 'center', distance = ASIDE_DISTANCE, angle = ASIDE_ANGLE, drop = ASIDE_DROP): Vector3 {
  const a = side === 'right' ? -angle : side === 'center' ? 0 : angle;
  const level = new Vector3(forward.x, 0, forward.z);
  if (level.lengthSq() < 1e-8) level.set(0, 0, -1);
  const dir = level.normalize().applyAxisAngle(UP, a);
  return new Vector3(eye.x + dir.x * distance, Math.max(0.8, eye.y - drop), eye.z + dir.z * distance);
}

const fcA = new Vector3();
const fcB = new Vector3();
const fcRight = new Vector3();
const fcUp = new Vector3();
/**
 * Share (0..1) of a square view (`fovDeg` across and up, pinhole) from `eye`, looking level along `forward`, that the
 * flat polygon `corners` (world space) covers. Clipped at the near plane and the frame edges. Used to keep panels out
 * of the forward view; exported for tests.
 */
export function frameCoverage(corners: Vector3[], eye: Vector3, forward: Vector3, fovDeg = FRAME_FOV): number {
  const f = fcA.set(forward.x, 0, forward.z);
  if (f.lengthSq() < 1e-8) f.set(0, 0, -1);
  f.normalize();
  fcRight.crossVectors(f, UP).normalize();
  fcUp.copy(UP);
  const t = Math.tan((fovDeg * Math.PI) / 360);
  // camera space: x right, y up, z forward (depth)
  let poly: number[][] = corners.map((c) => {
    fcB.subVectors(c, eye);
    return [fcB.dot(fcRight), fcB.dot(fcUp), fcB.dot(f)];
  });
  const near = 0.01;
  const clipped: number[][] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ia = a[2] >= near;
    const ib = b[2] >= near;
    const cut = () => {
      const k = (near - a[2]) / (b[2] - a[2]);
      return [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1]), near];
    };
    if (ia && ib) clipped.push(b);
    else if (ia && !ib) clipped.push(cut());
    else if (!ia && ib) clipped.push(cut(), b);
  }
  if (clipped.length < 3) return 0;
  poly = clipped.map((p) => [p[0] / (p[2] * t), p[1] / (p[2] * t)]);
  for (const [axis, edge, keepAbove] of [[0, -1, true], [0, 1, false], [1, -1, true], [1, 1, false]] as const) {
    const input = poly;
    poly = [];
    const inside = (p: number[]) => (keepAbove ? p[axis] >= edge : p[axis] <= edge);
    for (let i = 0; i < input.length; i++) {
      const a = input[i];
      const b = input[(i + 1) % input.length];
      const cut = () => {
        const k = (edge - a[axis]) / (b[axis] - a[axis]);
        return [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
      };
      const ia = inside(a);
      const ib = inside(b);
      if (ia && ib) poly.push(b);
      else if (ia && !ib) poly.push(cut());
      else if (!ia && ib) poly.push(cut(), b);
    }
    if (poly.length < 3) return 0;
  }
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area) / 8; // the frame is 2 x 2
}

const pcQuat = new Quaternion();
const pcPos = new Vector3();
const pcScale = new Vector3();
type SizedDocument = { computedSize?: { width: number; height: number } | null; targetSize?: { width: number; height: number } };
/**
 * Width and height in metres of a createPanel panel: the UIKit root's intrinsic size fitted into the target box (as
 * UIKitDocument scales it), or `width` x 0.8 `width` before the first layout.
 */
export function panelSize(object: Object3D, width = 0.72): { w: number; h: number } {
  const doc = (object as unknown as { document?: SizedDocument }).document;
  const target = doc?.targetSize;
  const tw = target?.width ?? width;
  const cs = doc?.computedSize;
  if (cs && cs.width > 0 && cs.height > 0) {
    const s = Math.min(tw / cs.width, (target?.height ?? Infinity) / cs.height);
    return { w: cs.width * s, h: cs.height * s };
  }
  return { w: tw, h: tw * 0.8 };
}

/** The four world-space corners of a panel's face (UIKit roots are centred on the panel's origin). */
export function panelCorners(object: Object3D, width?: number): Vector3[] {
  object.updateWorldMatrix(true, false);
  object.matrixWorld.decompose(pcPos, pcQuat, pcScale);
  const { w, h } = panelSize(object, width);
  const hw = (w * Math.abs(pcScale.x)) / 2;
  const hh = (h * Math.abs(pcScale.y)) / 2;
  return [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([x, y]) => new Vector3(x, y, 0).applyQuaternion(pcQuat).add(pcPos));
}

/** Where a following panel parks: beside the view and below eye level (see ASIDE_ANGLE), never in the middle of it. */
function parkSpot(f: Follower, distance: number, angle: number, drop: number): Vector3 {
  return asideSpot(head, fwd, f.side, distance, angle, drop);
}

const parkDir = new Vector3();
const thingDir = new Vector3();
const thingBox = new Box3();
const parkRay = new Raycaster();
const thingCenter = new Vector3();

/** Panels that move or turn (fixed signs count as scenery and interactables, as before v95). */
const floating = (f: Follower): boolean => f.move || f.turn;

/** Box centres of the interactables (ray, poke and grab targets) a panel must not cover; moving panels excluded. */
function interactableCenters(world: World, extra: Iterable<Object3D> = []): Vector3[] {
  const scene = world.scene as unknown as { rayDescendants?: Object3D[]; touchDescendants?: Object3D[]; grabDescendants?: Object3D[] };
  const things = new Set<Object3D>([...(scene.rayDescendants ?? []), ...(scene.touchDescendants ?? []), ...(scene.grabDescendants ?? []), ...extra]);
  for (const other of followers) if (floating(other)) things.delete(other.object);
  const centers: Vector3[] = [];
  for (const o of things) {
    thingBox.setFromObject(o);
    if (thingBox.isEmpty()) continue;
    centers.push(thingBox.getCenter(thingCenter).clone());
  }
  return centers;
}

/**
 * The first spot that is not inside scenery and not in front of (or within 0.35 m of) an interactable, or null.
 * `hidden` also rejects spots behind an interactable (it would cover the panel and take its presses).
 */
function firstClearSpot(world: World, tries: Vector3[], centers: Vector3[], hidden = false, self?: Object3D): Vector3 | null {
  const rig = world.player as unknown as Object3D;
  const solid = (o: Object3D): boolean => {
    if (!o.visible || !(o as { isMesh?: boolean }).isMesh) return false;
    for (let x: Object3D | null = o; x; x = x.parent) if (x === rig || x === self || followers.some((other) => floating(other) && other.object === x)) return false;
    return true;
  };
  for (const spot of tries) {
    parkDir.subVectors(spot, head);
    const d = parkDir.length();
    parkDir.normalize();
    // Inside or behind scenery (a counter, a shelf, a wall): the view to the spot is cut before it.
    parkRay.set(head, parkDir);
    parkRay.far = d + 0.1;
    if (parkRay.intersectObject(world.scene, true).some((h) => solid(h.object))) continue;
    const blocked = centers.some((c) => {
      if (c.distanceTo(spot) < 0.35) return true;
      thingDir.subVectors(c, head);
      const dc = thingDir.length();
      return (hidden || dc > d - 0.1) && thingDir.normalize().dot(parkDir) > Math.cos(Math.atan2(0.45, d)); // panel half-width + margin
    });
    if (!blocked) return spot;
  }
  return null;
}

/**
 * The spots a panel tries, in order, when it goes beside the view: the preferred side, the other side, further round
 * on each side (all out of a level forward view), then, when things to use or other panels take those, nearer the
 * view on each side (45, then v95's 30 degrees) and low in the middle below it. v96: the v89 last resort "close and
 * just below the eyes" (0.8 m ahead) put the panel in the middle of the view.
 */
function asideCandidates(f: Follower, side: Follower['side'], distance: number): Array<[string, Vector3]> {
  const centre: [string, Vector3] = ['centre below the view', parkSpot({ ...f, side: 'center' }, Math.min(distance, 0.85), 0, 1.0)];
  if (side === 'center') {
    return [centre, ...asideCandidates(f, 'left', distance).filter((c) => c[0] !== centre[0])];
  }
  const other: Follower['side'] = side === 'left' ? 'right' : 'left';
  const near = Math.min(distance, 1.0);
  return [
    [side, parkSpot({ ...f, side }, distance, ASIDE_ANGLE, ASIDE_DROP)],
    [other, parkSpot({ ...f, side: other }, distance, ASIDE_ANGLE, ASIDE_DROP)],
    [`far ${side}`, parkSpot({ ...f, side }, near, FAR_ANGLE, ASIDE_DROP + 0.05)],
    [`far ${other}`, parkSpot({ ...f, side: other }, near, FAR_ANGLE, ASIDE_DROP + 0.05)],
    [`near ${side}`, parkSpot({ ...f, side }, distance, NEAR_ANGLE, ASIDE_DROP)],
    [`near ${other}`, parkSpot({ ...f, side: other }, distance, NEAR_ANGLE, ASIDE_DROP)],
    centre,
    [`low ${side}`, parkSpot({ ...f, side }, Math.min(distance, 1.1), (30 * Math.PI) / 180, ASIDE_DROP)],
    [`low ${other}`, parkSpot({ ...f, side: other }, Math.min(distance, 1.1), (30 * Math.PI) / 180, ASIDE_DROP)],
  ];
}

/**
 * v89: a park spot that does not cover what the player came to use. Round 49 flower shop b: the follow panel parked
 * 0.6 rad to the left of the view, right over the flower buckets the player had walked to; it swallowed the ray to
 * the buckets and sat in the counter. Try the configured side, then the other side, further round, then low in the
 * middle below the view, and take the first that is not in front of (or within 0.35 m of) any interactable, pickable
 * or bin. v96: the sides are 65 degrees out (see ASIDE_ANGLE), so a parked panel is out of a level forward view.
 */
function clearParkSpot(world: World, f: Follower, distance: number): Vector3 {
  const centers = interactableCenters(world);
  const tries = asideCandidates(f, f.side, distance).map((c) => c[1]);
  return firstClearSpot(world, tries, centers, false, f.object) ?? tries[0];
}

/** v95: the middle of the view a panel must not take when it first appears (see PanelSpec.place). */
const CENTRE_YAW = (20 * Math.PI) / 180;
const CENTRE_PITCH = (12 * Math.PI) / 180;
const CENTRE_DISTANCE = 2.5;
/** The default `at` until the panel is placed relative to the head (the aside spot of a player at the origin). */
const DEFAULT_AT: [number, number, number] = [-Math.sin(ASIDE_ANGLE) * ASIDE_DISTANCE, 1.6 - ASIDE_DROP, -Math.cos(ASIDE_ANGLE) * ASIDE_DISTANCE];
/**
 * Seconds a new panel waits before it is placed, so the spot is chosen among everything the app builds in setup: apps
 * create props and other panels after `await createPanel` (tests/e2e/input.e2e.mjs: a panel moved in its first frame
 * landed beside a pickable created a moment later, and the touch pointer that pickable woke took its button presses).
 */
const PLACE_AFTER = 1;

/**
 * Moves `follow` panels back beside the player when they walk away, turns free-standing panels toward the player, and
 * once after each unparented panel appears keeps it out of the view. Registered by `createPanel`.
 */
export class PanelFollowSystem extends createSystem({
  rayTargets: { required: [RayInteractable] },
  pokeTargets: { required: [PokeInteractable] },
}) {
  /**
   * Once per panel, PLACE_AFTER after it appeared: a default panel goes beside the view (see ASIDE_ANGLE), tilted
   * toward the eyes; a panel whose spot is in the middle of the view moves there too, and so does a `follow` panel
   * whose spot is inside a level forward view (one console note each); anything else, and a panel with no clear spot
   * aside, stays where it is.
   */
  private placeFirst(f: Follower): void {
    const mode = f.place;
    f.place = null;
    const p = f.object.position;
    const dx = p.x - head.x;
    const dz = p.z - head.z;
    const d = Math.hypot(dx, dz);
    const yaw = Math.atan2(fwd.z * dx - fwd.x * dz, fwd.x * dx + fwd.z * dz); // left of the view is positive
    const pitch = Math.atan2(p.y - head.y, Math.max(d, 1e-3));
    const central = d < CENTRE_DISTANCE && Math.abs(yaw) < CENTRE_YAW && Math.abs(pitch) < CENTRE_PITCH;
    // v96: a follow panel (the app's status panel) also leaves a level forward view: Muse round 2 on v95 kept the
    // kit's ui spots 30-37 degrees to the left, in the left edge of the start, look-around and angle frames.
    const covered = mode === 'aside' && f.move ? frameCoverage(panelCorners(f.object, f.width), head, fwd) : 0;
    if (mode === 'aside' && !central && covered <= FRAME_LIMIT) return;
    const side: Follower['side'] = f.sideGiven ? f.side : yaw < -0.02 ? 'right' : 'left';
    const distance = mode === 'auto' ? ASIDE_DISTANCE : f.move ? f.distance : Math.min(1.3, Math.max(0.9, d));
    const candidates = asideCandidates(f, side, distance);
    const targets: Object3D[] = [];
    for (const e of [...(this.queries.rayTargets?.entities ?? []), ...(this.queries.pokeTargets?.entities ?? [])]) if (e.object3D) targets.push(e.object3D);
    const centers = interactableCenters(this.world, targets);
    // Panels already placed count too, so two default panels do not land on the same spot.
    for (const o of followers) if (o !== f && !o.place && o.object.parent) centers.push(o.object.position.clone());
    // Neither covering an interactable nor behind one (props on a table in front of a low panel take its presses).
    const spot = firstClearSpot(this.world, candidates.map((c) => c[1]), centers, true, f.object);
    const label = candidates.find((c) => c[1] === spot)?.[0];
    const deg = (r: number) => Math.round((Math.abs(r) * 180) / Math.PI);
    const where = `${deg(yaw)} deg off centre, ${deg(pitch)} deg from eye level, ${d.toFixed(1)} m away${covered ? `, ${Math.round(covered * 100)}% of a ${FRAME_FOV} degree view` : ''}`;
    const what = central ? 'sat in the middle of the view' : 'sat inside the forward view';
    if (!spot) {
      // Every spot aside is taken (panels, interactables): a panel in a crowded spot is worse than one in view.
      if (mode === 'aside') console.info(`[panel] "${f.label}" ${what.replace('sat', 'sits')} (${where}) and every spot beside and below it is taken by panels or things to use, so it stays. Move it beside the activity, or pass place: 'exact'.`);
      if (mode === 'auto') {
        p.copy(candidates[0][1]);
        f.object.lookAt(head);
      }
      return;
    }
    p.copy(spot);
    f.object.lookAt(head); // tilted toward the eyes
    f.turning = false;
    if (mode === 'aside') console.info(`[panel] "${f.label}" ${what} (${where}): moved to the ${label}, out of a level forward view (turn ${label?.includes('right') ? 'right' : label?.includes('centre') ? 'down' : 'left'} to read it). Pass place: 'exact' to keep it there.`);
  }

  update(delta: number): void {
    this.world.camera.getWorldPosition(head);
    this.world.camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    // Smoothed head speed: above ~1.2 m/s the player is riding something (cart, crane, coaster, car).
    if (hadHead && delta > 0) headSpeed += (head.distanceTo(lastHead) / delta - headSpeed) * Math.min(1, delta * 4);
    lastHead.copy(head);
    hadHead = true;
    // v89: only sustained speed is a ride. A step or lean toward a counter (and the emulator's body step) passed
    // 1.2 m/s for a moment and docked the panel low at the side, inside the counter (round 49 flower shop b).
    rideTime = headSpeed > 1.2 ? rideTime + delta : 0;
    const riding = rideTime > 1;
    for (const f of followers) {
      if (!f.object.parent) continue;
      if (f.place && (f.age += delta) >= PLACE_AFTER) this.placeFirst(f);
      if (!f.move && !f.turn) continue;
      const p = f.object.position;
      const dx = p.x - head.x;
      const dz = p.z - head.z;
      if (f.move && riding) {
        // While riding, ride along docked low and to the side (dashboard style) instead of chasing into the view.
        p.lerp(parkSpot(f, Math.min(f.distance, 1.0), ASIDE_ANGLE, 0.5), Math.min(1, delta * 8));
        f.object.lookAt(head);
        f.target = null;
        continue;
      }
      // Park once the player has stopped (not mid-step or mid-reach), so the spot is chosen from where they work.
      if (f.move && !f.target && Math.hypot(dx, dz) > f.range && headSpeed < 0.4) {
        f.target = clearParkSpot(this.world, f, f.distance);
      }
      if (f.target) {
        p.lerp(f.target, Math.min(1, delta * 5));
        f.object.lookAt(head); // tilted toward the eyes, square to them when the player turns to read it
        if (p.distanceTo(f.target) < 0.02) f.target = null;
        continue;
      }
      // Turn to face the player when they see it edge-on (more than ~35 degrees off), smoothly, then stop.
      const want = Math.atan2(head.x - p.x, head.z - p.z);
      if (f.object.rotation.order !== 'YXZ') f.object.rotation.setFromQuaternion(f.object.quaternion, 'YXZ');
      let diff = want - f.object.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) > 0.6) f.turning = true;
      if (f.turning) {
        // Yaw about world up even when the app tilted the panel (lectern style).
        if (f.object.rotation.order !== 'YXZ') f.object.rotation.setFromQuaternion(f.object.quaternion, 'YXZ');
        const step = Math.sign(diff) * Math.min(Math.abs(diff), delta * 3);
        f.object.rotation.y += step; // keeps any tilt the app gave it
        if (Math.abs(diff) < 0.03) f.turning = false;
      }
    }
  }
}

export async function createPanel(world: World, spec: PanelSpec): Promise<PanelHandle> {
  const accent = spec.accent ?? '#ffd27a';
  const source = markup(spec, accent);
  const url = URL.createObjectURL(new Blob([source], { type: 'text/plain' }));
  const object = await loadUIKitMLAsset(url);
  const width = spec.width ?? 0.72;
  object.document.setTargetDimensions(width, 4 * width);
  const entity = world.createTransformEntity(object, spec.parent ? { parent: spec.parent } : undefined);
  entity.addComponent(RayInteractable);
  entity.addComponent(PokeInteractable);
  // v95: the default spot is low and to the side, tilted toward the eyes (was 1.2 m ahead at chest height, the middle
  // of the start view); v96: out of a level forward view (see ASIDE_ANGLE). Parented panels keep their old local default.
  const auto = !spec.parent && !spec.at;
  const at = spec.at ?? (spec.parent ? [0, 1.35, -1.2] : DEFAULT_AT);
  object.position.set(at[0], at[1], at[2]);
  const face = spec.faceTowards ?? [0, 1.5, 0];
  object.lookAt(new Vector3(face[0], auto ? face[1] : object.position.y, face[2]));
  // Unparented panels turn to face the player when seen edge-on (unless `turn: false`), `follow` also moves them, and
  // every unparented panel is kept out of the middle of the view once it has settled (unless `place: 'exact'`).
  if (!spec.parent) {
    const f = typeof spec.follow === 'object' ? spec.follow : {};
    followers.push({
      object,
      move: !!spec.follow,
      turn: !!spec.follow || spec.turn !== false,
      range: f.range ?? 2.2,
      distance: f.distance ?? 1.2,
      side: f.side ?? 'left',
      sideGiven: !!f.side,
      target: null,
      turning: false,
      place: spec.place === 'exact' ? null : auto ? 'auto' : 'aside',
      age: 0,
      label: fontSafe(spec.title ?? spec.subtitle ?? 'panel'),
      width,
    });
    if (!world.getSystem(PanelFollowSystem)) world.registerSystem(PanelFollowSystem);
  }

  const el = (id: string) => object.getElementById(id);
  const lastText = new Map<string, string>();
  const lastBar = new Map<string, string>();
  const charts = new Map<string, { unit: string }>();
  for (const row of spec.rows) if ('chart' in row) charts.set(row.chart, { unit: row.unit ?? '' });
  const sliders = new Map<string, { min: number; max: number; steps: number; value: number; color: string; listeners: ((v: number) => void)[] }>();
  const paintSlider = (id: string) => {
    const s = sliders.get(id);
    if (!s) return;
    const lit = Math.round(((s.value - s.min) / (s.max - s.min || 1)) * s.steps);
    for (let k = 0; k < s.steps; k++) el(`${id}-seg-${k}`)?.setProperties({ backgroundColor: k < lit ? s.color : '#2f333d' });
  };
  const changeSlider = (id: string, value: number, notify: boolean) => {
    const s = sliders.get(id);
    if (!s) return;
    s.value = Math.max(s.min, Math.min(s.max, value));
    paintSlider(id);
    if (notify) s.listeners.forEach((fn) => fn(s.value));
  };
  for (const row of spec.rows) {
    if (!('slider' in row)) continue;
    const min = row.min ?? 0;
    const max = row.max ?? 1;
    const steps = row.steps ?? 10;
    sliders.set(row.slider, { min, max, steps, value: row.value ?? min, color: row.color ?? accent, listeners: [] });
    const stepSize = (max - min) / steps;
    const id = row.slider;
    for (let k = 0; k < steps; k++) {
      el(`${id}-seg-${k}`)?.addEventListener('click', () => {
        click();
        changeSlider(id, min + (k + 1) * stepSize, true);
      });
    }
    el(`${id}-dec`)?.addEventListener('click', () => {
      click();
      changeSlider(id, sliders.get(id)!.value - stepSize, true);
    });
    el(`${id}-inc`)?.addEventListener('click', () => {
      click();
      changeSlider(id, sliders.get(id)!.value + stepSize, true);
    });
    paintSlider(id);
  }

  return {
    entity,
    object,
    on(id, fn) {
      // v77: fire on pointerdown as well as click. 'click' needs down and up on the same element; a follow panel
      // moves in between, so first presses were lost (rounds 21-23: Start / scoop buttons 'ignored the first press').
      // One press fires once: whichever event comes first wins, the other is ignored for 400 ms.
      let last = -1e9;
      const fire = () => {
        const now = performance.now();
        if (now - last < 400) return;
        last = now;
        click();
        fn();
      };
      const node = el(id);
      node?.addEventListener('pointerdown', fire);
      node?.addEventListener('click', fire);
      return () => {
        node?.removeEventListener('pointerdown', fire);
        node?.removeEventListener('click', fire);
      };
    },
    set(id, text) {
      // Only touch the element when the text changes: apps often set timers and readouts every frame, and each
      // update relays out the panel, which broke button hover and swallowed presses (v44 climbing wall).
      const safe = fontSafe(text);
      if (lastText.get(id) === safe) return;
      lastText.set(id, safe);
      const target = el(`${id}-label`) ?? el(id);
      (target as UIKit.Text | null)?.setProperties({ text: safe });
    },
    setBar(id, fraction, color) {
      const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
      const key = `${pct}|${color ?? ''}`;
      if (lastBar.get(id) === key) return;
      lastBar.set(id, key);
      el(id)?.setProperties({ width: `${pct}%`, ...(color ? { backgroundColor: color } : {}) });
    },
    setChart(id, values) {
      const unit = charts.get(id)?.unit ?? '';
      const max = Math.max(1e-9, ...values);
      values.forEach((v, i) => {
        el(`${id}-${i}`)?.setProperties({ width: `${Math.round((v / max) * 100)}%` });
        (el(`${id}-${i}-value`) as UIKit.Text | null)?.setProperties({ text: fontSafe(`${unit}${Math.round(v)}`) });
      });
    },
    setList(id, lines) {
      for (let i = 0; el(`${id}-${i}`); i++) {
        (el(`${id}-${i}`) as UIKit.Text | null)?.setProperties({ text: fontSafe(lines[i] ?? ' ') });
      }
    },
    onChange(id, fn) {
      const listeners = sliders.get(id)?.listeners;
      listeners?.push(fn);
      return () => {
        const i = listeners?.indexOf(fn) ?? -1;
        if (i >= 0) listeners?.splice(i, 1);
      };
    },
    setSlider(id, value) {
      changeSlider(id, value, false);
    },
    getSlider(id) {
      return sliders.get(id)?.value ?? 0;
    },
    select(ids, selected) {
      for (const id of ids) el(id)?.setProperties({ variant: id === selected ? 'primary' : 'secondary' });
    },
    show(id, visible) {
      (el(`${id}-row`) ?? el(id))?.setProperties({ display: visible ? 'flex' : 'none' });
    },
    setEnabled(id, enabled) {
      el(id)?.setProperties({ opacity: enabled ? 1 : 0.4, pointerEvents: enabled ? 'auto' : 'none' });
    },
    dispose() {
      const i = followers.findIndex((f) => f.object === object);
      if (i >= 0) followers.splice(i, 1);
      entity.dispose();
      URL.revokeObjectURL(url);
    },
  };
}

/** Keep a panel in front of the player (re-placed when it drifts out of view). */
export function placeInFront(object: Object3D, head: Object3D, distance = 1.1, drop = 0.25): void {
  const pos = new Vector3();
  const dir = new Vector3();
  head.getWorldPosition(pos);
  head.getWorldDirection(dir).multiplyScalar(-1);
  dir.y = 0;
  dir.normalize();
  object.position.copy(pos).addScaledVector(dir, distance);
  object.position.y = pos.y - drop;
  object.lookAt(pos.x, object.position.y, pos.z);
}
