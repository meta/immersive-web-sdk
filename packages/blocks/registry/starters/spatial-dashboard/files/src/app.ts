/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Spatial dashboard: a work desk with a board of cards, a focus widget, two
 * panels and a desk assistant.
 *
 * - Cards (RayInteractable): look at one (gaze) or point at it, and it glows,
 *   brighter as your pinch closes; pinch (or pull the trigger) to pin it.
 * - Focus widget (DistanceGrabbable, MoveAtSource, translate only): pinch and
 *   move your hand to slide it; let go and it flies back to its dock.
 * - Widget panel: recolor the widget, or reset it (GrabSystem.forceRelease).
 * - Welcome panel (ScreenSpace in the browser, in the world in XR): Enter /
 *   Exit XR and a counter button with its own chime.
 * - Assistant (src/assistant.ts): tap it with a fingertip, ray or pinch.
 *
 * Content lives in src/content.ts, meshes in src/scene-assets/.
 */

import {
  createSystem,
  DistanceGrabbable,
  Entity,
  Grabbed,
  GrabSystem,
  Hovered,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PokeInteractable,
  Pressed,
  RayInteractable,
  Types,
  UIKit,
  UIKitMLAsset,
  Vector3,
  World,
} from '@iwsdk/core';
import { AssistantSystem } from './assistant.js';
import { WIDGET_THEMES } from './content.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { createDataPanels } from './data-panels.js';
import { playCue } from './blocks/kit/sfx.js';
import { configurePanels } from './panels.js';

interface CardInfo {
  id: string;
  title: string;
  detail: string;
}

/** Per-card state, resolved once when the card enters the query. */
interface CardState {
  info: CardInfo;
  /** Cloned per instance: prototypes share materials across every clone. */
  materials: MeshStandardMaterial[];
  pin?: MeshBasicMaterial;
  rest: Vector3;
  restScale: Vector3;
  /** Card-local +Z (its face) in parent space: the pop direction. */
  forward: Vector3;
  emissive: number;
  pinned: boolean;
}

interface WidgetState {
  core: MeshStandardMaterial;
  cage: LineBasicMaterial;
  halo: MeshBasicMaterial;
  haloObject: Mesh;
  haloStrength: number;
  rest: Vector3;
  grabOrigin: Vector3;
  returnStart: Vector3;
  returnElapsed: number;
  returning: boolean;
  wasGrabbed: boolean;
}

type Status = [text: string, color: string];

export class DashboardSystem extends createSystem(
  {
    // `excluded` keeps the systems apart: the widget (DistanceGrabbable), the
    // panels and the assistant (PokeInteractable) are ray targets too, but
    // they are not cards.
    cards: { required: [RayInteractable], excluded: [DistanceGrabbable, PokeInteractable] },
    pressedCards: { required: [RayInteractable, Pressed], excluded: [DistanceGrabbable, PokeInteractable] },
    widgets: { required: [DistanceGrabbable] },
  },
  {
    maxEmissive: { type: Types.Float32, default: 1.4 },
    fadeSpeed: { type: Types.Float32, default: 8 },
    /** Pop distance (m) toward the user while a card is pressed. */
    selectOffset: { type: Types.Float32, default: 0.04 },
    /** Seconds for a released widget to fly back to its dock. */
    returnDuration: { type: Types.Float32, default: 0.65 },
    /** Peak height (m) of the return arc. */
    returnArcHeight: { type: Types.Float32, default: 0.08 },
  },
) {
  private cards = new Map<number, CardState>();
  private widgetStates = new Map<number, WidgetState>();
  private target = new Vector3();
  private targetScale = new Vector3();
  private status?: UIKit.Text;
  private lastStatus = '';
  /** A short message (pin, reply, reset) shown over the live status for a moment. */
  private message: Status | null = null;
  private messageSeconds = 0;
  theme = 0;

  init(): void {
    this.status = this.world.getSceneObject<UIKitMLAsset>('welcome-panel')?.getElementById<UIKit.Text>('interaction-status') ?? undefined;
    this.cleanupFuncs.push(
      this.queries.cards.subscribe('qualify', (entity) => this.addCard(entity), true),
      this.queries.cards.subscribe('disqualify', (entity) => {
        const state = this.cards.get(entity.index);
        state?.materials.forEach((m) => m.dispose());
        state?.pin?.dispose();
        this.cards.delete(entity.index);
      }),
      this.queries.pressedCards.subscribe('qualify', (entity) => this.togglePin(entity)),
      this.queries.widgets.subscribe('qualify', (entity) => this.addWidget(entity), true),
      this.queries.widgets.subscribe('disqualify', (entity) => {
        const state = this.widgetStates.get(entity.index);
        state?.core.dispose();
        state?.cage.dispose();
        state?.halo.dispose();
        this.widgetStates.delete(entity.index);
      }),
    );
  }

  private addCard(entity: Entity): void {
    const object = entity.object3D;
    if (!object) return;
    let info: CardInfo | undefined;
    const materials: MeshStandardMaterial[] = [];
    let pin: MeshBasicMaterial | undefined;
    object.traverse((child) => {
      if (child.userData.card) info = child.userData.card as CardInfo;
      if (!(child instanceof Mesh)) return;
      // Labels, trim and the pin dot are decoration: only the card body and
      // its face may win ray/gaze targeting.
      if (child.name === 'card-deco' || child.name === 'card-pin') child.raycast = () => {};
      if (['card-face', 'card-accent', 'card-icon'].includes(child.name) && child.material instanceof MeshStandardMaterial) {
        child.material = child.material.clone();
        materials.push(child.material);
      }
      if (child.name === 'card-pin' && child.material instanceof MeshBasicMaterial) {
        pin = child.material = child.material.clone();
      }
    });
    if (!info) return; // A ray target that is not a dashboard card.
    this.cards.set(entity.index, {
      info,
      materials,
      pin,
      rest: object.position.clone(),
      restScale: object.scale.clone(),
      forward: new Vector3(0, 0, 1).applyQuaternion(object.quaternion),
      emissive: 0,
      pinned: false,
    });
  }

  private addWidget(entity: Entity): void {
    const object = entity.object3D;
    if (!object) return;
    let core: MeshStandardMaterial | undefined;
    let cage: LineBasicMaterial | undefined;
    let halo: MeshBasicMaterial | undefined;
    let haloObject: Mesh | undefined;
    object.traverse((child) => {
      if (child instanceof Mesh && child.name === 'widget-core' && child.material instanceof MeshStandardMaterial) {
        core = child.material = child.material.clone();
      } else if (child instanceof Mesh && child.name === 'widget-halo' && child.material instanceof MeshBasicMaterial) {
        halo = child.material = child.material.clone();
        haloObject = child;
        child.raycast = () => {};
      } else if (child instanceof LineSegments && child.name === 'widget-cage' && child.material instanceof LineBasicMaterial) {
        cage = child.material = child.material.clone();
        child.raycast = () => {};
      } else if (child.name === 'widget-dial') {
        child.raycast = () => {};
      }
    });
    if (!core || !cage || !halo || !haloObject) return;
    this.widgetStates.set(entity.index, {
      core,
      cage,
      halo,
      haloObject,
      haloStrength: 0,
      rest: object.position.clone(),
      grabOrigin: object.position.clone(),
      returnStart: object.position.clone(),
      returnElapsed: 0,
      returning: false,
      wasGrabbed: false,
    });
    this.applyTheme();
  }

  private togglePin(entity: Entity): void {
    const card = this.cards.get(entity.index);
    if (!card) return;
    card.pinned = !card.pinned;
    playCue(card.pinned ? 'pop' : 'tick');
    this.say(card.pinned ? [`${card.info.title} pinned: ${card.info.detail}`, '#9bc53d'] : [`${card.info.title} unpinned`, '#a7b0c0']);
  }

  /** Show a message on the welcome panel for a couple of seconds. */
  say(status: Status, seconds = 2.2): void {
    this.message = status;
    this.messageSeconds = seconds;
  }

  /** Pin or unpin a card by its asset id (debug / tests). */
  pressCard(id: string): boolean {
    for (const entity of this.queries.cards.entities) {
      if (this.cards.get(entity.index)?.info.id === id) {
        this.togglePin(entity);
        return true;
      }
    }
    return false;
  }

  setTheme(index: number): void {
    this.theme = Math.max(0, Math.min(WIDGET_THEMES.length - 1, index));
    this.applyTheme();
  }

  private applyTheme(): void {
    const theme = WIDGET_THEMES[this.theme];
    for (const state of this.widgetStates.values()) {
      state.core.color.setHex(theme.core);
      state.core.emissive.setHex(theme.emissive);
      state.cage.color.setHex(theme.accent);
      state.halo.color.setHex(theme.accent);
    }
  }

  /** Drop any grab, put the widget back on its dock and restore the first color. */
  resetWidget(): void {
    const grab = this.world.getSystem(GrabSystem);
    for (const entity of this.queries.widgets.entities) {
      grab?.forceRelease(entity);
      const state = this.widgetStates.get(entity.index);
      if (!state || !entity.object3D) continue;
      entity.object3D.position.copy(state.rest);
      state.returning = false;
      state.wasGrabbed = false;
    }
    this.setTheme(0);
  }

  state() {
    return {
      cards: [...this.cards.entries()].map(([index, c]) => ({ index, id: c.info.id, pinned: c.pinned, emissive: +c.emissive.toFixed(2) })),
      widgets: [...this.queries.widgets.entities].map((e) => ({
        index: e.index,
        position: e.object3D?.position.toArray().map((v) => +v.toFixed(3)),
        grabbed: e.hasComponent(Grabbed),
        returning: this.widgetStates.get(e.index)?.returning ?? false,
        theme: WIDGET_THEMES[this.theme].label,
      })),
      status: this.lastStatus,
    };
  }

  update(delta: number): void {
    const fade = Math.min(1, this.config.fadeSpeed.peek() * delta);
    const maxEmissive = this.config.maxEmissive.peek();
    const selectOffset = this.config.selectOffset.peek();
    const returnDuration = Math.max(0.01, this.config.returnDuration.peek());
    const returnArcHeight = Math.max(0, this.config.returnArcHeight.peek());

    // Pre-commit affordance: hover glow grows with the stronger hand's pinch.
    const hands = this.input.xr.visualAdapters.hand;
    const pinch = Math.max(hands.left.getPinchStrength(), hands.right.getPinchStrength());

    let hoveredCard: CardState | undefined;
    for (const entity of this.queries.cards.entities) {
      const card = this.cards.get(entity.index);
      const object = entity.object3D;
      if (!card || !object) continue;
      const pressed = entity.hasComponent(Pressed);
      const hovered = entity.hasComponent(Hovered);
      if (hovered) hoveredCard = card;
      let glow = card.pinned ? maxEmissive * 0.25 : 0;
      if (pressed) glow = maxEmissive;
      else if (hovered) glow = Math.max(glow, maxEmissive * (0.35 + 0.65 * pinch));
      card.emissive += (glow - card.emissive) * fade;
      for (const material of card.materials) material.emissiveIntensity = 0.04 + card.emissive;
      if (card.pin) card.pin.opacity += ((card.pinned ? 1 : 0) - card.pin.opacity) * fade;
      // Pop along the card's own face direction so every card in the arc moves toward the user.
      this.target.copy(card.forward).multiplyScalar(pressed ? selectOffset : 0).add(card.rest);
      object.position.lerp(this.target, fade);
      this.targetScale.copy(card.restScale).multiplyScalar(pressed ? 0.96 : hovered ? 1.035 : 1);
      object.scale.lerp(this.targetScale, fade);
    }

    let widgetStatus: Status | null = null;
    for (const entity of this.queries.widgets.entities) {
      const state = this.widgetStates.get(entity.index);
      const object = entity.object3D;
      if (!state || !object) continue;
      const grabbed = entity.hasComponent(Grabbed);
      const hovered = entity.hasComponent(Hovered);
      if (grabbed && !state.wasGrabbed) {
        state.returning = false;
        state.grabOrigin.copy(object.position);
        playCue('spawn');
      } else if (!grabbed && state.wasGrabbed) {
        // Released: fly back to the dock along an eased arc.
        state.returnStart.copy(object.position);
        state.returnElapsed = 0;
        state.returning = state.returnStart.distanceTo(state.rest) > 0.01;
        if (!state.returning) object.position.copy(state.rest);
        else playCue('pop', 0.6);
      }
      if (!grabbed && state.returning) {
        state.returnElapsed = Math.min(returnDuration, state.returnElapsed + delta);
        const progress = state.returnElapsed / returnDuration;
        const eased = 1 - (1 - progress) ** 3;
        this.target.lerpVectors(state.returnStart, state.rest, eased);
        this.target.y += Math.sin(Math.PI * eased) * Math.min(returnArcHeight, state.returnStart.distanceTo(state.rest) * 0.5);
        object.position.copy(this.target);
        if (progress >= 1) {
          object.position.copy(state.rest);
          state.returning = false;
        }
      }
      state.wasGrabbed = grabbed;

      const haloTarget = grabbed ? 1 : Math.max(state.returning ? 0.38 : 0, hovered ? 0.62 : 0);
      state.haloStrength += (haloTarget - state.haloStrength) * fade;
      state.halo.opacity = state.haloStrength;
      state.haloObject.visible = state.haloStrength > 0.01;
      state.haloObject.scale.setScalar(0.92 + state.haloStrength * 0.12);
      if (grabbed || state.returning) state.haloObject.rotation.z += delta * 1.8;
      state.cage.opacity = 0.22 + state.haloStrength * 0.58;
      state.core.emissiveIntensity = 0.08 + state.haloStrength * 0.72;

      if (grabbed) widgetStatus = [`Moving focus cube: ${Math.round(object.position.distanceTo(state.grabOrigin) * 100)} cm`, '#ffb36b'];
      else if (state.returning) widgetStatus ??= ['Focus cube returning to its dock', '#5bc0eb'];
      else if (hovered) widgetStatus ??= ['Focus cube: pinch and move your hand', '#ffb36b'];
    }

    this.messageSeconds = Math.max(0, this.messageSeconds - delta);
    if (this.messageSeconds === 0) this.message = null;
    const status: Status =
      widgetStatus ??
      this.message ??
      (hoveredCard
        ? [`${hoveredCard.info.title}: pinch to ${hoveredCard.pinned ? 'unpin' : 'pin'}`, '#5bc0eb']
        : ['Ready. Look at a card or the focus cube.', '#a7b0c0']);
    const key = status.join('|');
    if (key !== this.lastStatus) {
      this.lastStatus = key;
      this.status?.setProperties({ text: status[0], color: status[1] });
    }
  }
}

export function setupApp(world: World): void {
  void createDataPanels(world).then((data) => exposeDebug('dataPanels', { resetLayout: () => data.resetLayout(), ids: () => [...data.panels.keys()] }));
  world.registerSystem(DashboardSystem);
  world.registerSystem(AssistantSystem);
  const dashboard = world.getSystem(DashboardSystem)!;
  const assistant = world.getSystem(AssistantSystem)!;
  assistant.onReply = (text) => dashboard.say([`Assistant: ${text}`, '#74d8f1'], 3);
  const panels = configurePanels(world, dashboard);
  exposeDebug('dashboard', {
    state: () => ({ ...dashboard.state(), counter: panels.count(), assistantTaps: assistant.taps }),
    pressCard: (id: string) => dashboard.pressCard(id),
    setTheme: (i: number) => dashboard.setTheme(i),
    resetWidget: () => dashboard.resetWidget(),
  });
}
