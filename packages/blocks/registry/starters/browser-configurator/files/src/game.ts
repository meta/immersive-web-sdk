/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Browser-first product configurator. It runs in a normal desktop browser
 * (iwsdk.config.json world.xr is false). The desktop camera orbits the
 * product (src/mouselook.ts): left-drag the background to turn around it,
 * wheel or pinch to zoom, R or Reset view to go back. A short left click is a
 * ray that presses panel buttons and in-scene swatches or grabs the material
 * sample. CONFIG.camera = 'walk' swaps the orbit for a WASD showroom walk.
 * Every control is also ray- and poke-ready, so turning XR on (see USAGE.md)
 * makes the same scene work in a headset.
 *
 * - Styles and colours: the panel (configurator-panel: ScreenSpace in the
 *   browser, its world pose in XR) and the swatch board next to the product. Each press gives hover/press feedback
 *   and plays the click-sound node's inline AudioSource.
 * - Material sample: a dynamic physics cube you can pick up (OneHandGrabbable);
 *   Reset drops it from your hand and puts it back at the pose stored in its
 *   scene node metadata ("configurator.resetPose").
 *
 * Edit CONFIG and createProduct() to make it your product.
 */

import {
  AudioSource,
  AudioUtils,
  Color,
  createSystem,
  CylinderGeometry,
  Entity,
  GrabSystem,
  Grabbed,
  Group,
  Hovered,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OneHandGrabbable,
  PhysicsSystem,
  PokeInteractable,
  Pressed,
  RayInteractable,
  SphereGeometry,
  TorusGeometry,
  Transform,
  DoubleSide,
  UIKit,
  UIKitMLAsset,
  VisibilityState,
  World,
} from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { ColorSwatch, Configurator } from './components.js';
import { type CameraMode, DesktopCameraSystem } from './mouselook.js';
import { createBulb } from './scene-assets/showroom.scene-asset.js';

export const CONFIG = {
  title: 'Lamp Studio',
  /**
   * Desktop camera. 'orbit': drag to turn around the product, wheel/pinch to zoom,
   * R or Reset view to go back. 'walk': WASD showroom walk with mouse look.
   */
  camera: 'orbit' as CameraMode,
  /** Orbit pivot in world metres; null = centre of the product's bounds (follows createProduct()). */
  orbitTarget: null as [number, number, number] | null,
  /** Start, closest and farthest orbit distance in metres; null = fit the product so it fills the view. */
  orbitDistance: null as number | null,
  orbitMinDistance: null as number | null,
  orbitMaxDistance: null as number | null,
  /** Start angle around the product (0 = its front, +Z) and height angle above its centre. */
  orbitYawDeg: 0,
  orbitPitchDeg: 12,
  /** Slow turn after a few idle seconds (degrees per second, 0 = off); any input stops it. */
  orbitAutoRotateDegPerSec: 6,
  productName: 'lamp',
  currency: 'USD',
  /** Product styles (max 3 on the panel); createProduct() builds one group per style. */
  styles: [
    { name: 'Drum', price: 129 },
    { name: 'Cone', price: 149 },
    { name: 'Dome', price: 169 },
  ],
  /** Colours for the variant parts (max 6), shown on the panel and the swatch board. */
  colors: [
    { name: 'Crimson', color: 0xb3263a },
    { name: 'Navy', color: 0x23395d },
    { name: 'Sage', color: 0x8aa38b },
    { name: 'Mustard', color: 0xd8a32b },
    { name: 'Charcoal', color: 0x3b3d42 },
    { name: 'Cream', color: 0xece3d0 },
  ],
};

/** Scene node ids this file binds to (see LEVEL.md). */
const NODES = {
  panel: 'configurator-panel',
  productSpot: 'product-spot',
  swatchBoard: 'swatch-board',
  sample: 'material-sample',
  clickSound: 'click-sound',
};

/** Scene metadata key on the sample node holding its reset pose. */
const RESET_POSE_KEY = 'configurator.resetPose';

interface ResetPose {
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

/**
 * The product, origin at the bottom, front facing +Z. One child group per
 * CONFIG.styles entry (only the selected one is visible); meshes whose
 * material has userData.variant = true take the selected colour.
 */
function createProduct(): Group {
  const product = new Group();
  const brass = new MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.35, metalness: 0.8 });
  const fabric = new MeshStandardMaterial({ color: CONFIG.colors[0].color, roughness: 0.85, side: DoubleSide });
  fabric.userData.variant = true;
  const add = (parent: Object3D, mesh: Mesh, y: number) => {
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(product, new Mesh(new CylinderGeometry(0.1, 0.12, 0.03, 40), brass), 0.015);
  add(product, new Mesh(new CylinderGeometry(0.008, 0.008, 0.42, 12), brass), 0.24);
  const bulb = createBulb();
  bulb.position.y = 0.45;
  product.add(bulb);

  const drum = new Group();
  add(drum, new Mesh(new CylinderGeometry(0.15, 0.15, 0.2, 48, 1, true), fabric), 0.47);
  const cone = new Group();
  add(cone, new Mesh(new CylinderGeometry(0.06, 0.18, 0.22, 48, 1, true), fabric), 0.46);
  const dome = new Group();
  add(dome, new Mesh(new SphereGeometry(0.17, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), fabric), 0.4);
  add(dome, new Mesh(new CylinderGeometry(0.02, 0.02, 0.02, 12), brass), 0.575);
  [drum, cone, dome].forEach((group, i) => {
    group.name = `style-${i}`;
    product.add(group);
  });
  return product;
}

/** Free the geometries and materials under `root`. */
function disposeTree(root: Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    child.material.dispose();
  });
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** A colour button on the swatch board. */
interface Swatch {
  entity: Entity;
  mesh: Mesh;
  material: MeshStandardMaterial;
  index: number;
}

export class ConfiguratorSystem extends createSystem({
  pressed: { required: [Pressed] },
  grabbables: { required: [OneHandGrabbable] },
  configurators: { required: [Configurator] },
  colorSwatches: { required: [ColorSwatch] },
}) {
  /** The product's entity; its Configurator component holds the player's choices. */
  private configurator!: Entity;
  private product!: Group;
  private swatches: Swatch[] = [];
  private selectionRing?: Mesh;
  private status?: UIKit.Text;
  private price?: UIKit.Text;
  /** Click sounds requested so far (test hook). */
  private clicks = 0;

  init(): void {
    // Product on its plinth. The entity, with the player's choices, outlives a reload; the model is built again.
    this.product = createProduct();
    const reloaded = this.queries.configurators.entities.values().next().value;
    if (reloaded) this.configurator = reloaded;
    else {
      const spot = this.world.getSceneEntity(NODES.productSpot);
      this.configurator = this.world.createTransformEntity(new Group(), spot ? { parent: spot } : undefined);
      this.configurator.addComponent(Configurator);
    }
    this.configurator.object3D!.add(this.product);
    this.cleanupFuncs.push(() => {
      this.product.removeFromParent();
      disposeTree(this.product);
    });

    // After a reload the camera stays where the player turned it.
    if (!reloaded) this.setupCamera();

    this.createSwatches();
    this.wirePanel();
    this.applySelection();
    if (reloaded) this.status?.setProperties({ text: this.message });
    else this.saySelection();

    // A press on any swatch picks its colour.
    this.cleanupFuncs.push(
      this.queries.pressed.subscribe('qualify', (entity) => {
        const swatch = this.swatches.find((s) => s.entity === entity);
        if (swatch) this.setColor(swatch.index);
      }),
    );

    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === 'KeyR') this.resetView();
    };
    window.addEventListener('keydown', onKey);
    this.cleanupFuncs.push(() => window.removeEventListener('keydown', onKey));

    exposeDebug('configurator', {
      setStyle: (i: number) => this.setStyle(i),
      setColor: (i: number) => this.setColor(i),
      resetView: () => this.resetView(),
      resetSample: () => this.resetSample(),
      orbit: (dx: number, dy: number) => this.cameraSystem()?.orbit(dx, dy),
      zoom: (factor: number) => this.cameraSystem()?.zoom(factor),
      look: (dx: number, dy: number) => this.cameraSystem()?.look(dx, dy),
      camera: () => this.cameraSystem()?.state(),
      state: () => {
        const sample = this.world.getSceneEntity(NODES.sample);
        return {
          style: CONFIG.styles[this.style].name,
          color: CONFIG.colors[this.color].name,
          price: CONFIG.styles[this.style].price,
          camera: this.cameraSystem()?.state(),
          player: this.player.position.toArray().map((v) => Math.round(v * 100) / 100),
          sample: sample?.object3D?.position.toArray(),
          sampleHeld: sample?.hasComponent(Grabbed) ?? false,
          message: this.message,
          clicks: this.clicks,
          soundPlaying: Boolean(this.world.getSceneEntity(NODES.clickSound)?.getValue(AudioSource, '_isPlaying')),
        };
      },
    });
  }

  private get style(): number {
    return this.configurator.getValue(Configurator, 'style')!;
  }

  private get color(): number {
    return this.configurator.getValue(Configurator, 'color')!;
  }

  private get message(): string {
    return this.configurator.getValue(Configurator, 'message')!;
  }

  private cameraSystem(): DesktopCameraSystem | undefined {
    return this.world.getSystem(DesktopCameraSystem);
  }

  /** Desktop camera from CONFIG; the orbit frames the product unless CONFIG pins target/distances. */
  private setupCamera(): void {
    const camera = this.cameraSystem();
    if (!camera) return;
    const orbit = {
      target: CONFIG.orbitTarget ?? undefined,
      distance: CONFIG.orbitDistance ?? undefined,
      minDistance: CONFIG.orbitMinDistance ?? undefined,
      maxDistance: CONFIG.orbitMaxDistance ?? undefined,
      yawDeg: CONFIG.orbitYawDeg,
      pitchDeg: CONFIG.orbitPitchDeg,
      autoRotateDegPerSec: CONFIG.orbitAutoRotateDegPerSec,
    };
    camera.configure(CONFIG.camera, orbit);
    if (CONFIG.camera === 'orbit') camera.frame(this.product, orbit);
  }

  /** 3 x 2 colour buttons on the board face; each takes rays and fingertips. */
  private createSwatches(): void {
    const boardEntity = this.world.getSceneEntity(NODES.swatchBoard);
    const face = boardEntity?.object3D?.getObjectByName('board-face');
    if (!boardEntity || !face) return;
    // Entities from before a reload are used again, with new meshes.
    const existing = new Map([...this.queries.colorSwatches.entities].map((e) => [e.getValue(ColorSwatch, 'index'), e]));
    // Entity children must sit directly under an entity's object, so the slanted face gets one.
    const faceEntity =
      (existing.values().next().value?.getValue(Transform, 'parent') as Entity | undefined) ??
      this.world.createTransformEntity(face, { parent: boardEntity });
    const geometry = new CylinderGeometry(0.05, 0.05, 0.03, 32).rotateX(Math.PI / 2);
    CONFIG.colors.forEach((option, index) => {
      const material = new MeshStandardMaterial({ color: option.color, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0 });
      let entity = existing.get(index);
      if (!entity) {
        entity = this.world.createTransformEntity(new Mesh(geometry, material), { parent: faceEntity });
        entity.object3D!.position.set(((index % 3) - 1) * 0.13, index < 3 ? 0.06 : -0.06, 0.015);
        entity.addComponent(RayInteractable);
        entity.addComponent(PokeInteractable);
        entity.addComponent(ColorSwatch, { index });
      }
      const mesh = entity.object3D as unknown as Mesh;
      mesh.geometry = geometry;
      mesh.material = material;
      mesh.name = `swatch-${index}`;
      mesh.castShadow = true;
      this.swatches.push({ entity, mesh, material, index });
    });
    this.selectionRing = new Mesh(
      new TorusGeometry(0.062, 0.007, 8, 40),
      new MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }),
    );
    this.selectionRing.raycast = () => {};
    face.add(this.selectionRing);
    this.cleanupFuncs.push(() => {
      geometry.dispose();
      for (const swatch of this.swatches) swatch.material.dispose();
      this.selectionRing!.removeFromParent();
      disposeTree(this.selectionRing!);
    });
  }

  private panel(): UIKitMLAsset | undefined {
    return this.world.getSceneObject<UIKitMLAsset>(NODES.panel);
  }

  private wirePanel(): void {
    const panel = this.panel();
    if (!panel) return;
    panel.getElementById<UIKit.Text>('cfg-title')?.setProperties({ text: CONFIG.title });
    this.status = panel.getElementById<UIKit.Text>('cfg-status') ?? undefined;
    this.price = panel.getElementById<UIKit.Text>('cfg-price') ?? undefined;
    const on = (id: string, fn: () => void) => {
      const button = panel.getElementById(id);
      button?.addEventListener('click', fn);
      this.cleanupFuncs.push(() => button?.removeEventListener('click', fn));
    };
    CONFIG.styles.forEach((style, i) => {
      on(`style-${i}`, () => this.setStyle(i));
    });
    for (let i = CONFIG.styles.length; i < 3; i++) panel.getElementById(`style-${i}`)?.setProperties({ display: 'none' });
    CONFIG.colors.forEach((option, i) => {
      panel.getElementById(`color-${i}`)?.setProperties({ backgroundColor: hex(option.color) });
      on(`color-${i}`, () => this.setColor(i));
    });
    for (let i = CONFIG.colors.length; i < 6; i++) panel.getElementById(`color-${i}`)?.setProperties({ display: 'none' });
    on('reset-view', () => this.resetView());
    panel
      .getElementById<UIKit.Text>('cfg-help')
      ?.setProperties({
        text:
          CONFIG.camera === 'orbit'
            ? 'Drag to turn the view, scroll or pinch to zoom, R resets the view. Click to pick, or grab the sample.'
            : 'WASD to walk. Hold the right mouse button or drag to look. Click to pick, or grab the sample. R resets the view.',
      });
    on('reset-sample', () => this.resetSample());
    on('enter-xr', () => {
      this.click();
      this.world.launchXR();
    });
    // Enter VR only where XR is turned on and not already in a session.
    const xr = panel.getElementById('enter-xr');
    // v90: a fixed page-level Enter VR button too. Builds that add a DOM side panel pushed the 3D view (and the
    // panel's own Enter VR corner) off-screen, leaving no way into VR (round 32 wedding planner b, round 30 kitchen a).
    const ownPageXr = document.getElementById('enter-vr-page') as HTMLButtonElement | null;
    const pageXr = ownPageXr ?? document.createElement('button');
    if (!ownPageXr) {
      pageXr.id = 'enter-vr-page';
      pageXr.textContent = 'Enter VR';
      pageXr.style.cssText =
        'position:fixed;right:16px;bottom:16px;z-index:10000;padding:10px 18px;font:600 15px system-ui,sans-serif;border:0;border-radius:10px;background:#2563eb;color:#fff;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3)';
      document.body.appendChild(pageXr);
    }
    pageXr.onclick = () => {
      this.click();
      this.world.launchXR();
    };
    this.cleanupFuncs.push(
      this.world.visibilityState.subscribe((state) => {
        const show = this.world.xrEnabled && state === VisibilityState.NonImmersive;
        xr?.setProperties({ display: show ? 'flex' : 'none' });
        pageXr.style.display = show ? 'block' : 'none';
      }),
      () => {
        pageXr.onclick = null;
        if (!ownPageXr) pageXr.remove();
      },
    );
  }

  /** Audible feedback: the click-sound node's inline AudioSource (non-positional). */
  private click(): void {
    const sound = this.world.getSceneEntity(NODES.clickSound);
    if (!sound) return;
    AudioUtils.play(sound);
    this.clicks++;
  }

  private say(text: string): void {
    this.configurator.setValue(Configurator, 'message', text);
    this.status?.setProperties({ text });
  }

  setStyle(i: number): void {
    this.configurator.setValue(Configurator, 'style', Math.max(0, Math.min(CONFIG.styles.length - 1, i)));
    this.click();
    this.applySelection();
    this.saySelection();
  }

  setColor(i: number): void {
    this.configurator.setValue(Configurator, 'color', Math.max(0, Math.min(CONFIG.colors.length - 1, i)));
    this.click();
    this.applySelection();
    this.saySelection();
  }

  private applySelection(): void {
    const style = CONFIG.styles[this.style];
    const option = CONFIG.colors[this.color];
    this.product.children.forEach((child) => {
      if (child.name.startsWith('style-')) child.visible = child.name === `style-${this.style}`;
    });
    const color = new Color(option.color);
    this.product.traverse((child) => {
      const material = (child as Mesh).material as MeshStandardMaterial | undefined;
      if (material?.userData?.variant) material.color.copy(color);
    });
    // The sample shows the chosen colour too.
    const sample = this.world.getSceneObject<Mesh>(NODES.sample);
    (sample?.material as MeshStandardMaterial | undefined)?.color.copy(color);
    const swatch = this.swatches[this.color];
    if (swatch && this.selectionRing) this.selectionRing.position.set(swatch.mesh.position.x, swatch.mesh.position.y, 0.031);
    const panel = this.panel();
    CONFIG.styles.forEach((_, i) =>
      panel?.getElementById(`style-${i}`)?.setProperties({ variant: i === this.style ? 'primary' : 'secondary' }),
    );
    CONFIG.colors.forEach((_, i) =>
      panel?.getElementById(`color-${i}`)?.setProperties({ borderColor: i === this.color ? '#ffffff' : '#6b6f7a' }),
    );
    this.price?.setProperties({ text: `${style.price} ${CONFIG.currency}` });
  }

  private saySelection(): void {
    this.say(`${CONFIG.styles[this.style].name} ${CONFIG.productName} in ${CONFIG.colors[this.color].name}.`);
  }

  /** Back to the start view (orbit: front of the product at the start distance). */
  resetView(): void {
    this.cameraSystem()?.resetView();
    this.click();
  }

  /** Drop the sample from any hand and put it back at its scene-authored pose. */
  resetSample(): void {
    const sample = this.world.getSceneEntity(NODES.sample);
    const pose = sample?.object3D?.userData.iwsdkSceneMetadata?.[RESET_POSE_KEY] as ResetPose | undefined;
    this.click();
    if (!sample || !pose) {
      this.say(`The sample node needs ${RESET_POSE_KEY} metadata.`);
      return;
    }
    this.world.getSystem(GrabSystem)?.forceRelease(sample);
    this.world.getSystem(PhysicsSystem)?.setBodyTransform(sample, pose);
    // A release from the hand turns into a throw a frame later (kit's HeldPhysicsSystem);
    // apply the pose again once that has happened so the sample stays put.
    this.configurator.setValue(Configurator, 'resetFrames', 4);
    this.say('Sample is back on its stand.');
  }

  private settleReset(): void {
    const frames = this.configurator.getValue(Configurator, 'resetFrames')!;
    if (frames <= 0) return;
    const sample = this.world.getSceneEntity(NODES.sample);
    if (!sample || sample.hasComponent(Grabbed)) return;
    this.configurator.setValue(Configurator, 'resetFrames', frames - 1);
    if (frames > 1) return;
    const pose = sample.object3D?.userData.iwsdkSceneMetadata?.[RESET_POSE_KEY] as ResetPose | undefined;
    if (pose) this.world.getSystem(PhysicsSystem)?.setBodyTransform(sample, pose);
  }

  update(): void {
    this.settleReset();
    // Swatches: grow and glow on hover, flash on press. A press must not move the
    // surface away from the fingertip, or a poke flickers between down and up.
    for (const swatch of this.swatches) {
      const pressed = swatch.entity.hasComponent(Pressed);
      const hovered = pressed || swatch.entity.hasComponent(Hovered);
      swatch.material.emissiveIntensity = pressed ? 0.45 : hovered ? 0.2 : 0;
      swatch.mesh.scale.setScalar(hovered ? 1.1 : 1);
    }
    // Grabbables glow while hovered or held.
    for (const entity of this.queries.grabbables.entities) {
      const material = (entity.object3D as Mesh | undefined)?.material as MeshStandardMaterial | undefined;
      if (!material?.emissive) continue;
      material.emissive.set(0xffe08a);
      material.emissiveIntensity = entity.hasComponent(Grabbed) ? 0.35 : entity.hasComponent(Hovered) ? 0.15 : 0;
    }
  }
}

export function setupGame(world: World): void {
  // The camera system first: ConfiguratorSystem configures it once the product exists.
  world.registerSystem(DesktopCameraSystem).registerSystem(ConfiguratorSystem);
}
