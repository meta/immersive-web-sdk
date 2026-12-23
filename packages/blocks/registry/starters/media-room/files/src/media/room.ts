/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Room wiring: the two composition layers (screen and playlist), the welcome
 * panel (ScreenSpace in the browser, world space in XR) and the remote panel,
 * the room lights and a non-positional UI click.
 */

import {
  AudioSource,
  AudioUtils,
  createSystem,
  DirectionalLightComponent,
  Entity,
  HemisphereLightComponent,
  PointLightComponent,
  SpotLightComponent,
  UIKit,
  UIKitMLAsset,
  VisibilityState,
  XRCylinderLayer,
  XRQuadLayer,
} from '@iwsdk/core';
import { exposeDebug } from '../blocks/kit/debug.js';
import { disposeTree } from './canvas-plane.js';
import { RoomLight, UiSound } from './components.js';
import { createPlaylist, PLAYLIST_ASPECT } from './playlist-layer.js';
import { createFilm } from './screen-layer.js';
import { SpeakerSystem } from './speakers.js';
import { media, requireConfig } from './state.js';
import { soundUrl } from './synth.js';

/** Scene node ids this system uses. */
export const NODES = {
  screen: 'screen-layer',
  playlist: 'playlist-layer',
  welcome: 'welcome-panel',
  remote: 'remote-panel',
  lights: ['fill-light', 'key-light', 'sconce-left', 'sconce-right'],
};

/** Visible size of the layers (meters). The screen frame in the room matches SCREEN. */
export const SCREEN = { width: 3.2, height: 1.8 };
export const PLAYLIST = { radius: 1.5, centralAngle: 0.95 };

const LIGHT_COMPONENTS = [HemisphereLightComponent, DirectionalLightComponent, PointLightComponent, SpotLightComponent];

export class MediaRoomSystem extends createSystem({ uiSounds: { required: [UiSound] } }) {
  private uiSound?: Entity;
  private lights: Array<{ entity: Entity; component: (typeof LIGHT_COMPONENTS)[number] }> = [];
  private status?: UIKit.Text;

  init(): void {
    const config = requireConfig();

    // Non-positional UI sound: plays from the listener wherever you stand.
    this.uiSound = this.queries.uiSounds.entities.values().next().value;
    if (!this.uiSound) {
      this.uiSound = this.world.createEntity();
      this.uiSound.addComponent(UiSound);
      this.uiSound.addComponent(AudioSource, {
        src: soundUrl('click'),
        positional: false,
        volume: 0.6,
        playbackMode: 'overlap',
        maxInstances: 4,
      });
    }

    // Screen: a quad layer showing the film. The layers outlive a reload; their content is built again.
    const film = createFilm();
    const screen = this.world.getSceneEntity(NODES.screen);
    if (!screen?.hasComponent(XRQuadLayer)) {
      screen?.addComponent(XRQuadLayer, {
        width: SCREEN.width,
        height: SCREEN.height,
        pixelWidth: 1600,
        pixelHeight: 900,
      });
    }
    screen?.setValue(XRQuadLayer, 'renderCallback', () => film.render(this.world.renderer));

    // Playlist: a cylinder layer curved around the viewing seat.
    const playlist = createPlaylist();
    const curved = this.world.getSceneEntity(NODES.playlist);
    if (!curved?.hasComponent(XRCylinderLayer)) {
      curved?.addComponent(XRCylinderLayer, {
        radius: PLAYLIST.radius,
        centralAngle: PLAYLIST.centralAngle,
        aspectRatio: PLAYLIST_ASPECT,
        pixelWidth: 1440,
        pixelHeight: 600,
      });
    }
    curved?.setValue(XRCylinderLayer, 'renderCallback', () => playlist.render(this.world.renderer));
    this.cleanupFuncs.push(() => {
      screen?.setValue(XRQuadLayer, 'renderCallback', null);
      curved?.setValue(XRCylinderLayer, 'renderCallback', null);
      disposeTree(film.scene);
      disposeTree(playlist.scene);
    });

    for (const id of NODES.lights) {
      const entity = this.world.getSceneEntity(id);
      const component = entity && LIGHT_COMPONENTS.find((c) => entity.hasComponent(c));
      if (!entity || !component) continue;
      // Only once: after a reload the lights can be dimmed.
      if (!entity.hasComponent(RoomLight)) entity.addComponent(RoomLight, { base: Number(entity.getValue(component, 'intensity')) });
      this.lights.push({ entity, component });
    }

    this.wireWelcome();
    this.wireRemote();

    exposeDebug('media', {
      press: (slot: number) => {
        const speakers = this.world.getSystem(SpeakerSystem);
        const entity = speakers?.entityForSlot(slot);
        if (entity) speakers!.press(entity);
        return media.speakers[slot]?.event;
      },
      toggleFilm: () => this.toggleFilm(),
      toggleLights: () => this.toggleLights(),
      stopAll: () => this.stopAll(),
      state: () => ({
        title: config.title,
        film: { ...media.film },
        lightsDimmed: media.lightsDimmed,
        player: this.player.position.toArray().map((v) => Math.round(v * 100) / 100),
        nowPlaying: media.nowPlaying,
        speakers: media.speakers.map((s) => ({ ...s })),
        layers: { screen: Boolean(screen?.hasComponent(XRQuadLayer)), playlist: Boolean(curved?.hasComponent(XRCylinderLayer)) },
      }),
    });
  }

  private click(): void {
    if (this.uiSound) AudioUtils.play(this.uiSound);
  }

  /** Run `fn`, with a click sound, when a panel button is pressed. */
  private onPress(panel: UIKitMLAsset, id: string, fn: () => void): void {
    const button = panel.getElementById(id);
    const press = () => (this.click(), fn());
    button?.addEventListener('click', press);
    this.cleanupFuncs.push(() => button?.removeEventListener('click', press));
  }

  private wireWelcome(): void {
    const panel = this.world.getSceneObject<UIKitMLAsset>(NODES.welcome);
    if (!panel) return;
    panel.getElementById<UIKit.Text>('welcome-title')?.setProperties({ text: requireConfig().title });
    const enter = panel.getElementById('xr-button');
    const exit = panel.getElementById('exit-button');
    this.onPress(panel, 'xr-button', () => this.world.launchXR());
    this.onPress(panel, 'exit-button', () => this.world.exitXR());
    this.cleanupFuncs.push(
      this.world.visibilityState.subscribe((state) => {
        const is2D = state === VisibilityState.NonImmersive;
        enter?.setProperties({ display: is2D ? 'flex' : 'none' });
        exit?.setProperties({ display: is2D ? 'none' : 'flex' });
      }),
    );
  }

  private wireRemote(): void {
    const panel = this.world.getSceneObject<UIKitMLAsset>(NODES.remote);
    if (!panel) return;
    this.status = panel.getElementById<UIKit.Text>('remote-status') ?? undefined;
    this.onPress(panel, 'film-toggle', () => this.toggleFilm());
    this.onPress(panel, 'lights-toggle', () => this.toggleLights());
    this.onPress(panel, 'stop-all', () => this.stopAll());
    this.refreshRemote();
  }

  private refreshRemote(text?: string): void {
    const panel = this.world.getSceneObject<UIKitMLAsset>(NODES.remote);
    panel?.getElementById<UIKit.Text>('film-label')?.setProperties({ text: media.film.playing ? 'Pause film' : 'Play film' });
    panel?.getElementById<UIKit.Text>('lights-label')?.setProperties({ text: media.lightsDimmed ? 'Lights up' : 'Dim lights' });
    if (text) this.status?.setProperties({ text });
  }

  toggleFilm(): boolean {
    media.film.playing = !media.film.playing;
    this.refreshRemote(media.film.playing ? 'Film playing.' : 'Film paused.');
    return media.film.playing;
  }

  toggleLights(): boolean {
    media.lightsDimmed = !media.lightsDimmed;
    const level = media.lightsDimmed ? requireConfig().dimLevel : 1;
    for (const { entity, component } of this.lights) entity.setValue(component, 'intensity', entity.getValue(RoomLight, 'base')! * level);
    this.refreshRemote(media.lightsDimmed ? 'Lights dimmed for the screening.' : 'Lights up.');
    return media.lightsDimmed;
  }

  stopAll(): void {
    this.world.getSystem(SpeakerSystem)?.stopAll();
    this.refreshRemote('All speakers stopped.');
  }
}
