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
  Material,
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
import { AssistantSystem, onAssistantReply } from './assistant.js';
import { WIDGET_THEMES } from './content.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { createDataPanels } from './data-panels.js';
import { playCue } from './blocks/kit/sfx.js';
import { Card, Dashboard, FocusWidget } from './components.js';
import { configurePanels } from './panels.js';

interface CardInfo {
  id: string;
  title: string;
  detail: string;
}

/** A card's model, resolved once when the card enters the query. Its state is in the Card component. */
interface CardState {
  entity: Entity;
  info: CardInfo;
  /** Cloned per instance: prototypes share materials across every clone. */
  materials: MeshStandardMaterial[];
  pin?: MeshBasicMaterial;
  /** Card-local +Z (its face) in parent space: the pop direction. */
  forward: Vector3;
  /** Put the prototype's materials back. */
  release(): void;
}

/** The widget's model. Its state is in the FocusWidget component. */
interface WidgetState {
  core: MeshStandardMaterial;
  cage: LineBasicMaterial;
  halo: MeshBasicMaterial;
  haloObject: Mesh;
  release(): void;
}

/** Give a mesh its own copy of its material; `undo` takes the function that puts the shared one back. */
function ownMaterial<T extends Material>(mesh: Mesh | LineSegments, material: T, undo: Array<() => void>): T {
  const copy = material.clone();
  mesh.material = copy;
  undo.push(() => {
    mesh.material = material;
    copy.dispose();
  });
  return copy;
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
  private rest = new Vector3();
  private returnStart = new Vector3();
  private status?: UIKit.Text;
  private lastStatus = '';
  /** The welcome panel; its Dashboard component holds what the panels show. */
  private panel!: Entity;

  init(): void {
    this.panel = this.world.requireSceneEntity('welcome-panel');
    if (!this.panel.hasComponent(Dashboard)) this.panel.addComponent(Dashboard);
    this.status = this.world.getSceneObject<UIKitMLAsset>('welcome-panel')?.getElementById<UIKit.Text>('interaction-status') ?? undefined;
    this.cleanupFuncs.push(
      this.queries.cards.subscribe('qualify', (entity) => this.addCard(entity), true),
      this.queries.cards.subscribe('disqualify', (entity) => {
        this.cards.get(entity.index)?.release();
        this.cards.delete(entity.index);
      }),
      this.queries.pressedCards.subscribe('qualify', (entity) => this.togglePin(entity)),
      this.queries.widgets.subscribe('qualify', (entity) => this.addWidget(entity), true),
      this.queries.widgets.subscribe('disqualify', (entity) => {
        this.widgetStates.get(entity.index)?.release();
        this.widgetStates.delete(entity.index);
      }),
      () => {
        for (const state of [...this.cards.values(), ...this.widgetStates.values()]) state.release();
      },
    );
    configurePanels(this.world, this, this.cleanupFuncs);
  }

  get theme(): number {
    return this.panel.getValue(Dashboard, 'theme')!;
  }

  private addCard(entity: Entity): void {
    const object = entity.object3D;
    if (!object) return;
    let info: CardInfo | undefined;
    const materials: MeshStandardMaterial[] = [];
    let pin: MeshBasicMaterial | undefined;
    const undo: Array<() => void> = [];
    object.traverse((child) => {
      if (child.userData.card) info = child.userData.card as CardInfo;
      if (!(child instanceof Mesh)) return;
      // Labels, trim and the pin dot are decoration: only the card body and
      // its face may win ray/gaze targeting.
      if (child.name === 'card-deco' || child.name === 'card-pin') child.raycast = () => {};
      if (['card-face', 'card-accent', 'card-icon'].includes(child.name) && child.material instanceof MeshStandardMaterial) {
        materials.push(ownMaterial(child, child.material, undo));
      }
      if (child.name === 'card-pin' && child.material instanceof MeshBasicMaterial) {
        pin = ownMaterial(child, child.material, undo);
      }
    });
    if (!info) return; // A ray target that is not a dashboard card.
    // Only once: after a reload the card can be popped out.
    if (!entity.hasComponent(Card)) entity.addComponent(Card, { rest: object.position.toArray(), restScale: object.scale.toArray() });
    const card: CardState = {
      entity,
      info,
      materials,
      pin,
      forward: new Vector3(0, 0, 1).applyQuaternion(object.quaternion),
      release: () => undo.forEach((fn) => fn()),
    };
    this.cards.set(entity.index, card);
    this.drawCard(card);
  }

  private drawCard({ entity, materials, pin }: CardState): void {
    for (const material of materials) material.emissiveIntensity = 0.04 + entity.getValue(Card, 'emissive')!;
    if (pin) pin.opacity = entity.getValue(Card, 'pinOpacity')!;
  }

  private addWidget(entity: Entity): void {
    const object = entity.object3D;
    if (!object) return;
    let core: MeshStandardMaterial | undefined;
    let cage: LineBasicMaterial | undefined;
    let halo: MeshBasicMaterial | undefined;
    let haloObject: Mesh | undefined;
    const undo: Array<() => void> = [];
    object.traverse((child) => {
      if (child instanceof Mesh && child.name === 'widget-core' && child.material instanceof MeshStandardMaterial) {
        core = ownMaterial(child, child.material, undo);
      } else if (child instanceof Mesh && child.name === 'widget-halo' && child.material instanceof MeshBasicMaterial) {
        halo = ownMaterial(child, child.material, undo);
        haloObject = child;
        child.raycast = () => {};
      } else if (child instanceof LineSegments && child.name === 'widget-cage' && child.material instanceof LineBasicMaterial) {
        cage = ownMaterial(child, child.material, undo);
        child.raycast = () => {};
      } else if (child.name === 'widget-dial') {
        child.raycast = () => {};
      }
    });
    if (!core || !cage || !halo || !haloObject) return;
    if (!entity.hasComponent(FocusWidget)) entity.addComponent(FocusWidget, { rest: object.position.toArray() });
    const state: WidgetState = { core, cage, halo, haloObject, release: () => undo.forEach((fn) => fn()) };
    this.widgetStates.set(entity.index, state);
    this.applyTheme();
    this.drawHalo(state, entity.getValue(FocusWidget, 'haloStrength')!);
  }

  private drawHalo(state: WidgetState, strength: number): void {
    state.halo.opacity = strength;
    state.haloObject.visible = strength > 0.01;
    state.haloObject.scale.setScalar(0.92 + strength * 0.12);
    state.cage.opacity = 0.22 + strength * 0.58;
    state.core.emissiveIntensity = 0.08 + strength * 0.72;
  }

  private togglePin(entity: Entity): void {
    const card = this.cards.get(entity.index);
    if (!card) return;
    const pinned = !entity.getValue(Card, 'pinned');
    entity.setValue(Card, 'pinned', pinned);
    playCue(pinned ? 'pop' : 'tick');
    this.say(pinned ? [`${card.info.title} pinned: ${card.info.detail}`, '#9bc53d'] : [`${card.info.title} unpinned`, '#a7b0c0']);
  }

  /** Show a message on the welcome panel for a couple of seconds. */
  say([text, color]: Status, seconds = 2.2): void {
    this.panel.setValue(Dashboard, 'message', text);
    this.panel.setValue(Dashboard, 'messageColor', color);
    this.panel.setValue(Dashboard, 'messageSeconds', seconds);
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
    this.panel.setValue(Dashboard, 'theme', Math.max(0, Math.min(WIDGET_THEMES.length - 1, index)));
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
      if (!this.widgetStates.has(entity.index) || !entity.object3D) continue;
      entity.object3D.position.fromArray(entity.getVectorView(FocusWidget, 'rest'));
      entity.setValue(FocusWidget, 'returning', false);
      entity.setValue(FocusWidget, 'wasGrabbed', false);
    }
    this.setTheme(0);
  }

  state() {
    return {
      cards: [...this.cards.entries()].map(([index, c]) => ({ index, id: c.info.id, pinned: c.entity.getValue(Card, 'pinned'), emissive: +c.entity.getValue(Card, 'emissive')!.toFixed(2) })),
      widgets: [...this.queries.widgets.entities].map((e) => ({
        index: e.index,
        position: e.object3D?.position.toArray().map((v) => +v.toFixed(3)),
        grabbed: e.hasComponent(Grabbed),
        returning: this.widgetStates.has(e.index) && e.getValue(FocusWidget, 'returning'),
        theme: WIDGET_THEMES[this.theme].label,
      })),
      status: this.lastStatus,
      counter: this.panel.getValue(Dashboard, 'done')!,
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
      const pinned = entity.getValue(Card, 'pinned')!;
      let glow = pinned ? maxEmissive * 0.25 : 0;
      if (pressed) glow = maxEmissive;
      else if (hovered) glow = Math.max(glow, maxEmissive * (0.35 + 0.65 * pinch));
      const emissive = entity.getValue(Card, 'emissive')!;
      const pinOpacity = entity.getValue(Card, 'pinOpacity')!;
      entity.setValue(Card, 'emissive', emissive + (glow - emissive) * fade);
      entity.setValue(Card, 'pinOpacity', pinOpacity + ((pinned ? 1 : 0) - pinOpacity) * fade);
      this.drawCard(card);
      // Pop along the card's own face direction so every card in the arc moves toward the user.
      this.target.copy(card.forward).multiplyScalar(pressed ? selectOffset : 0).add(this.rest.fromArray(entity.getVectorView(Card, 'rest')));
      object.position.lerp(this.target, fade);
      this.targetScale.fromArray(entity.getVectorView(Card, 'restScale')).multiplyScalar(pressed ? 0.96 : hovered ? 1.035 : 1);
      object.scale.lerp(this.targetScale, fade);
    }

    let widgetStatus: Status | null = null;
    for (const entity of this.queries.widgets.entities) {
      const state = this.widgetStates.get(entity.index);
      const object = entity.object3D;
      if (!state || !object) continue;
      const grabbed = entity.hasComponent(Grabbed);
      const hovered = entity.hasComponent(Hovered);
      const wasGrabbed = entity.getValue(FocusWidget, 'wasGrabbed')!;
      let returning = entity.getValue(FocusWidget, 'returning')!;
      this.rest.fromArray(entity.getVectorView(FocusWidget, 'rest'));
      if (grabbed && !wasGrabbed) {
        returning = false;
        object.position.toArray(entity.getVectorView(FocusWidget, 'grabOrigin'));
        playCue('spawn');
      } else if (!grabbed && wasGrabbed) {
        // Released: fly back to the dock along an eased arc.
        object.position.toArray(entity.getVectorView(FocusWidget, 'returnStart'));
        entity.setValue(FocusWidget, 'returnElapsed', 0);
        returning = object.position.distanceTo(this.rest) > 0.01;
        if (!returning) object.position.copy(this.rest);
        else playCue('pop', 0.6);
      }
      if (!grabbed && returning) {
        const elapsed = Math.min(returnDuration, entity.getValue(FocusWidget, 'returnElapsed')! + delta);
        entity.setValue(FocusWidget, 'returnElapsed', elapsed);
        const progress = elapsed / returnDuration;
        const eased = 1 - (1 - progress) ** 3;
        this.returnStart.fromArray(entity.getVectorView(FocusWidget, 'returnStart'));
        this.target.lerpVectors(this.returnStart, this.rest, eased);
        this.target.y += Math.sin(Math.PI * eased) * Math.min(returnArcHeight, this.returnStart.distanceTo(this.rest) * 0.5);
        object.position.copy(this.target);
        if (progress >= 1) {
          object.position.copy(this.rest);
          returning = false;
        }
      }
      entity.setValue(FocusWidget, 'returning', returning);
      entity.setValue(FocusWidget, 'wasGrabbed', grabbed);

      const haloTarget = grabbed ? 1 : Math.max(returning ? 0.38 : 0, hovered ? 0.62 : 0);
      const strength = entity.getValue(FocusWidget, 'haloStrength')!;
      entity.setValue(FocusWidget, 'haloStrength', strength + (haloTarget - strength) * fade);
      this.drawHalo(state, entity.getValue(FocusWidget, 'haloStrength')!);
      if (grabbed || returning) state.haloObject.rotation.z += delta * 1.8;

      if (grabbed) {
        const moved = object.position.distanceTo(this.target.fromArray(entity.getVectorView(FocusWidget, 'grabOrigin')));
        widgetStatus = [`Moving focus cube: ${Math.round(moved * 100)} cm`, '#ffb36b'];
      } else if (returning) widgetStatus ??= ['Focus cube returning to its dock', '#5bc0eb'];
      else if (hovered) widgetStatus ??= ['Focus cube: pinch and move your hand', '#ffb36b'];
    }

    const messageSeconds = Math.max(0, this.panel.getValue(Dashboard, 'messageSeconds')! - delta);
    this.panel.setValue(Dashboard, 'messageSeconds', messageSeconds);
    const message: Status | null =
      messageSeconds > 0 ? [this.panel.getValue(Dashboard, 'message')!, this.panel.getValue(Dashboard, 'messageColor')!] : null;
    const status: Status =
      widgetStatus ??
      message ??
      (hoveredCard
        ? [`${hoveredCard.info.title}: pinch to ${hoveredCard.entity.getValue(Card, 'pinned') ? 'unpin' : 'pin'}`, '#5bc0eb']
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
  // Looked up on every call: a reload replaces the systems.
  const dashboard = () => world.getSystem(DashboardSystem)!;
  onAssistantReply((text) => dashboard().say([`Assistant: ${text}`, '#74d8f1'], 3));
  exposeDebug('dashboard', {
    state: () => ({ ...dashboard().state(), assistantTaps: world.getSystem(AssistantSystem)!.taps }),
    pressCard: (id: string) => dashboard().pressCard(id),
    setTheme: (i: number) => dashboard().setTheme(i),
    resetWidget: () => dashboard().resetWidget(),
  });
}
