/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Interactive controls, screens and labels. Controls face +Z (mounted on a
 * front panel) unless noted; the moving cap / arm / needle is its own named
 * part, and an emissive `glow.interact` ring marks it as interactable.
 *
 * Labels: asset factories stay DOM-free. labelPlate() adds a plane mesh named
 * `label`; its text is painted with canvasDrawText wherever a canvas exists
 * (browsers, the APK runtime), or with the painter the app registers with
 * setDrawText() (null: plain plates), or later with setLabel().
 */

import {
  CanvasTexture,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
} from '@iwsdk/core';
import { lathe, rbox, rod, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { cbox, cyl, sphere, torus } from '../geo.js';
import { isToken, type Look, tokenColor } from '../look.js';

const faceZ = (g: ReturnType<typeof cyl>) => g.rotateX(Math.PI / 2);

export interface ButtonOpts {
  r?: number;
  look: Look;
  /** Housing material. */
  base?: Look;
  /** Emissive ring (default 'glow.interact'; false = none). */
  ring?: Look | false;
  name?: string;
  /** Square cap instead of round. */
  square?: boolean;
}

/** Push button: housing + cap part (pivot at rest; press moves it along -Z by 40 % of r). */
export function button(b: B, o: ButtonOpts): B {
  const r = o.r ?? 0.02;
  const base = o.base ?? 'plastic.dark';
  if (o.square) b.add(rbox(r * 2.6, r * 2.6, r * 0.5, r * 0.2), base, { p: [0, 0, r * 0.25] });
  else b.add(faceZ(cyl(r * 1.3, r * 0.5, 20)), base);
  if (o.ring !== false) b.add(torus(r * 1.08, r * 0.09, 6, 24), o.ring ?? 'glow.interact', { p: [0, 0, r * 0.5] });
  const cap = b.part(o.name ?? 'button', { p: [0, 0, r * 0.5] });
  if (o.square) cap.add(rbox(r * 1.9, r * 1.9, r * 0.5, r * 0.25), o.look, { p: [0, 0, r * 0.2] });
  else cap.add(faceZ(lathe([[0, 0], [r, 0], [r, r * 0.35], [r * 0.85, r * 0.5], [0, r * 0.55]], 20, 45)), o.look);
  cap.mark('press', [0, 0, r * 0.55]);
  return cap;
}

/** Rotary knob with a pointer line; part rotates about Z. */
export function knob(b: B, o: { r?: number; look: Look; pointer?: Look; name?: string; skirt?: Look }): B {
  const r = o.r ?? 0.018;
  if (o.skirt) b.add(faceZ(cyl(r * 1.5, r * 0.12, 24)), o.skirt);
  const k = b.part(o.name ?? 'knob');
  const g = lathe([[0, 0], [r, 0], [r * 0.95, r * 0.9], [r * 0.8, r * 1.05], [0, r * 1.08]], 24, 40);
  // knurling
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const y = p.getY(i);
    if (y > 0.001 && y < r * 0.85) {
      const f = 1 + 0.04 * Math.cos(a * 24);
      p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
    }
  }
  k.add(faceZ(g), o.look);
  k.add(rbox(r * 0.16, r * 0.8, r * 0.1, r * 0.04), o.pointer ?? 'paint.white', { p: [0, r * 0.45, r * 1.06] });
  k.mark('axis', [0, 0, r * 1.08]);
  return k;
}

/** Lever on a base: arm part rotates about X (rotation.x from -0.6 to 0.6). */
export function lever(b: B, o: { len?: number; look: Look; knob?: Look; base?: Look; name?: string }): B {
  const len = o.len ?? 0.12;
  b.add(rbox(len * 0.5, len * 0.22, len * 0.4, len * 0.05), o.base ?? 'metal.dark', { p: [0, 0, len * 0.11] });
  const arm = b.part(o.name ?? 'lever', { p: [0, 0, len * 0.2] });
  arm.add(rod([0, 0, 0], [0, len, 0], len * 0.05, len * 0.04, 10), o.look);
  arm.add(sphere(len * 0.11, 14, 10), o.knob ?? 'plastic.primary', { p: [0, len, 0] });
  arm.mark('tip', [0, len, 0]);
  return arm;
}

/** Toggle switch: plate + bat part that tilts about X. */
export function toggle(b: B, o: { size?: number; look: Look; plate?: Look; name?: string }): B {
  const s = o.size ?? 0.03;
  b.add(rbox(s * 1.2, s * 2, s * 0.25, s * 0.1), o.plate ?? 'plastic.white', { p: [0, 0, s * 0.12] });
  const bat = b.part(o.name ?? 'switch', { p: [0, 0, s * 0.25], r: [-0.4, 0, 0] });
  bat.add(rod([0, 0, 0], [0, 0, s * 0.8], s * 0.12, s * 0.09, 10), o.look);
  bat.add(sphere(s * 0.14, 10, 8), o.look, { p: [0, 0, s * 0.8] });
  return bat;
}

export interface DialOpts {
  r?: number;
  /** Face, rim, needle materials. */
  look?: Look;
  rim?: Look;
  needle?: Look;
  ticks?: number;
  /** Sweep of the scale in radians (default 270 degrees), centred at the top. */
  sweep?: number;
  /** Coloured arcs: [from 0..1, to 0..1, look]. */
  zones?: [number, number, Look][];
  name?: string;
}

/**
 * Gauge / scale dial facing +Z: face, tick marks, coloured zones, needle part
 * (pivot at the centre, rotation.z; dialAngle() maps 0..1 to the sweep).
 */
export function dial(b: B, o: DialOpts): B {
  const r = o.r ?? 0.05;
  const sweepA = o.sweep ?? Math.PI * 1.5;
  b.add(faceZ(cyl(r, r * 0.04, 40)), o.look ?? 'paint.white');
  b.add(torus(r * 1.02, r * 0.06, 8, 40), o.rim ?? 'metal.steel', { p: [0, 0, r * 0.04] });
  const ticks = o.ticks ?? 10;
  for (let i = 0; i <= ticks * 2; i++) {
    const t = i / (ticks * 2);
    const a = Math.PI / 2 + sweepA / 2 - t * sweepA;
    const major = i % 2 === 0;
    const l = major ? r * 0.16 : r * 0.08;
    const rr = r * 0.86;
    b.add(cbox(l, major ? r * 0.035 : r * 0.022, r * 0.012), 'ink', {
      p: [Math.cos(a) * (rr - l / 2), Math.sin(a) * (rr - l / 2), r * 0.045],
      r: [0, 0, a],
    });
  }
  for (const [f0, f1, look] of o.zones ?? []) {
    const n = Math.max(2, Math.round((f1 - f0) * 24));
    for (let i = 0; i < n; i++) {
      const t0 = f0 + ((f1 - f0) * i) / n;
      const t1 = f0 + ((f1 - f0) * (i + 1)) / n;
      const a0 = Math.PI / 2 + sweepA / 2 - t0 * sweepA;
      const a1 = Math.PI / 2 + sweepA / 2 - t1 * sweepA;
      const am = (a0 + a1) / 2;
      const len = Math.abs(a1 - a0) * r * 0.62;
      b.add(cbox(r * 0.07, len * 1.05, r * 0.01), look, { p: [Math.cos(am) * r * 0.62, Math.sin(am) * r * 0.62, r * 0.043], r: [0, 0, am] });
    }
  }
  const needle = b.part(o.name ?? 'needle', { p: [0, 0, r * 0.06] });
  needle.add(rbox(r * 0.05, r * 0.82, r * 0.012, r * 0.01), o.needle ?? 'paint.primary', { p: [0, r * 0.3, 0] });
  needle.add(faceZ(cyl(r * 0.08, r * 0.025, 14)), o.rim ?? 'metal.steel', { p: [0, 0, 0] });
  needle.mark('pointer', [0, r * 0.7, 0]);
  needle.p.g.userData.sweep = sweepA;
  return needle;
}

/** rotation.z for a dial needle at fraction t (0..1) of a sweep (default 270 degrees). */
export function dialAngle(t: number, sweepA = Math.PI * 1.5): number {
  return sweepA / 2 - Math.min(1, Math.max(0, t)) * sweepA;
}

/** Grid of keys facing +Z; marks key0..keyN (row-major from the top left). */
export function keypad(b: B, o: { rows?: number; cols?: number; key?: number; gap?: number; look: Look; base?: Look }): void {
  const rows = o.rows ?? 4;
  const cols = o.cols ?? 3;
  const k = o.key ?? 0.018;
  const g = o.gap ?? k * 0.35;
  const W = cols * k + (cols + 1) * g;
  const H = rows * k + (rows + 1) * g;
  b.add(rbox(W, H, k * 0.4, k * 0.15), o.base ?? 'plastic.dark', { p: [0, 0, k * 0.2] });
  let n = 0;
  for (let rI = 0; rI < rows; rI++)
    for (let c = 0; c < cols; c++) {
      const x = -W / 2 + g + k / 2 + c * (k + g);
      const y = H / 2 - g - k / 2 - rI * (k + g);
      b.add(rbox(k, k, k * 0.35, k * 0.18), o.look, { p: [x, y, k * 0.5] });
      b.mark(`key${n++}`, [x, y, k * 0.7]);
    }
}

/** Slider / fader: track along X and a cap part that slides (position.x within +-len / 2). */
export function slider(b: B, o: { len?: number; look: Look; track?: Look; name?: string }): B {
  const len = o.len ?? 0.1;
  b.add(rbox(len + 0.02, 0.014, 0.008, 0.003), o.track ?? 'plastic.dark', { p: [0, 0, 0.004] });
  b.add(rbox(len, 0.003, 0.002, 0.001), 'ink', { p: [0, 0, 0.0085] });
  const cap = b.part(o.name ?? 'slider', { p: [0, 0, 0.008] });
  cap.add(rbox(0.014, 0.024, 0.014, 0.003), o.look, { p: [0, 0, 0.007] });
  cap.add(rbox(0.002, 0.02, 0.002, 0.0008), 'paint.white', { p: [0, 0, 0.0145] });
  return cap;
}

/** Screen: bezel + a `display` plane mesh with UVs (set its material.map to a texture or video). Faces +Z. */
export function screenFace(b: B, o: { w: number; h: number; bezel?: number; look?: Look; screen?: Look; depth?: number; name?: string }): Mesh {
  const bz = o.bezel ?? Math.min(o.w, o.h) * 0.05;
  const d = o.depth ?? Math.max(0.01, bz * 0.8);
  b.add(rbox(o.w + bz * 2, o.h + bz * 2, d, Math.min(bz * 0.6, d * 0.45)), o.look ?? 'plastic.dark', { p: [0, 0, -d / 2] });
  const m = b.mesh(o.name ?? 'display', new PlaneGeometry(o.w, o.h), o.screen ?? 'glow.screen', { p: [0, 0, 0.0008] });
  return m;
}

// ------------------------------------------------------------------ labels

export interface LabelStyle {
  /** Plate size in metres (the painter keeps this aspect ratio). */
  w: number;
  h: number;
  /** CSS colours. */
  bg: string;
  fg: string;
  font?: string;
  /** Draw a thin inner border. */
  border?: boolean;
  /** Text to show instead when the device has no font for `text` (kana / kanji signs on a device without CJK fonts). */
  alt?: string;
}

/** Turns text into a texture (canvas in the browser). Never called at import time. */
export type DrawText = (text: string, style: LabelStyle) => Texture;

let painter: DrawText | null = null;
let painterSet = false;

/**
 * Replace the label painter (null: labels stay plain plates). Not needed for text: v96 paints labels with
 * canvasDrawText by default wherever a canvas exists. Muse round 2 ramen stall (v95): no app registered a painter,
 * so every kit sign was a blank glowing plate ("a large blank white signboard hangs over the stall").
 */
export function setDrawText(fn: DrawText | null | undefined): void {
  painter = fn ?? null;
  painterSet = fn !== undefined; // undefined: back to the default
}

function hasCanvas(): boolean {
  const doc = (globalThis as { document?: { createElement?: unknown } }).document;
  return !!doc && typeof doc.createElement === 'function';
}

/** The painter in force: the app's, else the canvas one when a canvas exists (never in Node or a worker). */
export function activePainter(): DrawText | null {
  if (painterSet) return painter === canvasDrawText && !hasCanvas() ? null : painter;
  return hasCanvas() ? canvasDrawText : null;
}

/** Plates at least this big count as signs: never left blank (see labelMaterial). */
const SIGN_W = 0.3;
const SIGN_H = 0.12;

const glyphCache = new Map<string, boolean>();
/**
 * False when the device has no font for some of `text`'s non-Latin characters: they would draw as boxes ("tofu").
 * Each character is drawn and compared with a private-use character, which no font draws.
 */
function hasGlyphs(text: string, fontOf: (n: number) => string): boolean {
  const chars = [...new Set([...text].filter((ch) => (ch.codePointAt(0) ?? 0) > 0x24f && !/\s/u.test(ch)))].slice(0, 8);
  if (!chars.length) return true;
  const font = fontOf(48);
  const key = `${font}|${chars.join('')}`;
  const hit = glyphCache.get(key);
  if (hit !== undefined) return hit;
  let ok = true;
  try {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    const shot = (ch: string) => {
      g.clearRect(0, 0, 64, 64);
      g.font = font;
      g.fillStyle = '#000';
      g.textBaseline = 'middle';
      g.fillText(ch, 4, 32);
      const d = g.getImageData(0, 0, 64, 64).data;
      let h = 0;
      for (let i = 3; i < d.length; i += 4) h = (h * 31 + d[i]) | 0;
      return `${h}:${Math.round(g.measureText(ch).width)}`;
    };
    const tofu = shot('\uE000');
    ok = chars.every((ch) => shot(ch) !== tofu);
  } catch {
    ok = true;
  }
  glyphCache.set(key, ok);
  return ok;
}

const textCache = new Map<string, Texture>();

/** A ready-made browser painter: bold centred text on a plate colour (cached per text + style). */
export function canvasDrawText(text: string, s: LabelStyle): Texture {
  const key = `${text}|${s.w.toFixed(3)}|${s.h.toFixed(3)}|${s.bg}|${s.fg}|${s.font ?? ''}|${s.border ? 1 : 0}|${s.alt ?? ''}`;
  const hit = textCache.get(key);
  if (hit) return hit;
  // v96: painted by default now, so size the canvas to the plate: 256 px for a 28 cm tall sign, 64 px for a price tag
  // (a night market's 53 labels at a fixed 256 px took ~25 MB of textures).
  const px = Math.max(64, Math.min(256, Math.round(s.h * 900)));
  const W = Math.max(32, Math.round(px * Math.min(4, s.w / s.h)));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = px;
  const g = c.getContext('2d')!;
  g.fillStyle = s.bg;
  g.fillRect(0, 0, W, px);
  if (s.border) {
    g.strokeStyle = s.fg;
    g.globalAlpha = 0.5;
    g.lineWidth = px * 0.035;
    g.strokeRect(px * 0.06, px * 0.06, W - px * 0.12, px - px * 0.12);
    g.globalAlpha = 1;
  }
  g.fillStyle = s.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const family = s.font ?? 'bold %spx system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const fontOf = (n: number) => (family.includes('%s') ? family.replace('%s', String(n)) : `bold ${n}px ${family}`);
  // v96: no font for the text (kana on a device without CJK fonts): the plate's alt text, else its ornament, never boxes.
  let shown = text;
  if (shown.trim() && !hasGlyphs(shown, fontOf)) shown = s.alt && hasGlyphs(s.alt, fontOf) ? s.alt : '';
  if (!shown.trim()) {
    drawSignArt(g, W, px, s.fg);
  } else {
    const lines = shown.split('\n');
    let size = Math.round((px * 0.62) / lines.length);
    g.font = fontOf(size);
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    if (widest > W * 0.86) {
      size = Math.floor((size * W * 0.86) / widest);
      g.font = fontOf(size);
    }
    lines.forEach((l, i) => g.fillText(l, W / 2, px / 2 + (i - (lines.length - 1) / 2) * size * 1.1));
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  textCache.set(key, tex);
  return tex;
}

/** A sign with nothing to say still reads as a sign: a double frame and a row of diamonds in the text colour. */
function drawSignArt(g: CanvasRenderingContext2D, W: number, H: number, fg: string): void {
  g.save();
  g.strokeStyle = fg;
  g.fillStyle = fg;
  g.globalAlpha = 0.85;
  g.lineWidth = H * 0.035;
  g.strokeRect(H * 0.07, H * 0.07, W - H * 0.14, H - H * 0.14);
  g.lineWidth = H * 0.015;
  g.strokeRect(H * 0.14, H * 0.14, W - H * 0.28, H - H * 0.28);
  const n = Math.max(1, Math.min(5, Math.round(W / H)));
  const r = H * 0.11;
  for (let i = 0; i < n; i++) {
    const x = (W * (i + 1)) / (n + 1);
    g.beginPath();
    g.moveTo(x, H / 2 - r);
    g.lineTo(x + r * 0.7, H / 2);
    g.lineTo(x, H / 2 + r);
    g.lineTo(x - r * 0.7, H / 2);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function cssOf(look: Look | string | undefined, fallback: string): string {
  if (look === undefined) return fallback;
  if (typeof look === 'number') return `#${look.toString(16).padStart(6, '0')}`;
  if (typeof look === 'string') return isToken(look) ? `#${tokenColor(look).getHexString()}` : look;
  return `#${look.color.getHexString()}`;
}

/**
 * The label's material: its text painted on the plate colour. v96: a sign-sized plate (30 x 12 cm or more) with no
 * text gets an ornament instead of a blank plate; small blank labels (bottle labels, book covers) stay plain paper.
 */
function labelMaterial(text: string | undefined, style: LabelStyle): MeshStandardMaterial {
  const p = activePainter();
  const sign = style.w >= SIGN_W && style.h >= SIGN_H;
  if (p && (text?.trim() || sign)) {
    return new MeshStandardMaterial({ map: p(text?.trim() ? text : '', style), roughness: 0.75, metalness: 0 });
  }
  return new MeshStandardMaterial({ color: style.bg, roughness: 0.8, metalness: 0 });
}

export interface LabelOpts {
  w: number;
  h: number;
  text?: string;
  /** Plate background and text colours (token or CSS). */
  bg?: Look;
  fg?: Look;
  /** Frame / backing material; false = no backing (sticker). */
  plate?: Look | false;
  font?: string;
  border?: boolean;
  name?: string;
  /** Backing thickness (default 4 mm). */
  t?: number;
  /** Shown instead of `text` when the device has no font for it (see LabelStyle.alt). */
  alt?: string;
}

/** A label plate facing +Z, centred on the origin, with a `label` plane mesh in front. */
export function labelPlate(b: B, o: LabelOpts): Mesh {
  const t = o.t ?? 0.004;
  if (o.plate !== false) b.add(rbox(o.w + 0.008, o.h + 0.008, t, Math.min(0.004, t * 0.45)), o.plate ?? 'wood.dark', { p: [0, 0, -t / 2] });
  const style: LabelStyle = { w: o.w, h: o.h, bg: cssOf(o.bg, '#f4f1ea'), fg: cssOf(o.fg, '#1e1f24'), font: o.font, border: o.border, alt: o.alt };
  const mesh = b.mesh(o.name ?? 'label', new PlaneGeometry(o.w, o.h), 'paper.white', { p: [0, 0, 0.0007] });
  mesh.material = labelMaterial(o.text, style);
  mesh.userData.label = { text: o.text ?? '', style };
  mesh.castShadow = false;
  return mesh;
}

/** Change the text of every `label` mesh in an asset (needs a painter from setDrawText). */
export function setLabel(obj: Object3D, text: string, name = 'label'): void {
  if (!activePainter()) console.warn('setLabel: no canvas to paint labels on here (or setDrawText(null) was called)');
  obj.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || o.name !== name || !m.userData.label) return;
    const style = m.userData.label.style as LabelStyle;
    (m.material as MeshStandardMaterial).dispose();
    m.material = labelMaterial(text, style);
    m.userData.label.text = text;
  });
}

/** Helper for parts that want a plain coloured disc facing +Z (status lamps, lenses). */
export function lamp(b: B, o: { r: number; look: Look; rim?: Look; name?: string; at?: V3 }): B {
  const at = o.at ?? [0, 0, 0];
  if (o.rim) b.add(faceZ(cyl(o.r * 1.35, o.r * 0.4, 18)), o.rim, { p: at });
  const l = b.part(o.name ?? 'lamp', { p: [at[0], at[1], at[2] + (o.rim ? o.r * 0.4 : 0)] });
  l.add(sphere(o.r, 14, 8).scale(1, 1, 0.55), o.look);
  return l;
}

