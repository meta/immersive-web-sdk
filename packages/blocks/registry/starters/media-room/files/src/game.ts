/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Media room: a screening and listening room.
 *
 * - The screen is a WebXR quad composition layer (XRQuadLayer) and the curved
 *   "now playing / playlist" panel a cylinder layer (XRCylinderLayer). Each
 *   renderCallback draws its own offscreen three.js scene through
 *   world.renderer.render (src/media/screen-layer.ts, playlist-layer.ts).
 * - Four speakers are spatial AudioSource emitters with a 45/180 degree cone.
 *   They differ only in playbackMode (restart, fade-restart, overlap, ignore);
 *   pressing one (poke or ray) plays it through AudioUtils.play
 *   (src/media/speakers.ts). The remote's clicks are a non-positional sound.
 * - The welcome panel is ScreenSpace in the browser, the remote a world-space
 *   panel; LocomotionEnvironment on the room lets the visitor walk around.
 *
 * Edit CONFIG to retitle the room, the film and the tracks. Speakers, layers
 * and panels are scene nodes in public/scenes/main.iwsdk.scene.json.
 */

import { World } from '@iwsdk/core';
import { MediaRoomSystem } from './media/room.js';
import { SpeakerSystem } from './media/speakers.js';
import { configureMedia, type MediaConfig } from './media/state.js';

export const CONFIG: MediaConfig = {
  title: 'Screening and listening room',
  film: {
    title: 'Night Drive',
    seconds: 60,
    cards: ['NIGHT DRIVE', 'a procedural short', 'quad layer: sharp text', 'drawn every frame', 'by three.js', '', '', 'thanks for watching', '', 'NIGHT DRIVE'],
  },
  /** Keyed by the Speaker { track } value of each speaker node. */
  tracks: {
    drums: { title: 'Drum loop', sound: 'drums', color: 0xff6b5e },
    pad: { title: 'Warm pad', sound: 'pad', color: 0x5ec8ff },
    bells: { title: 'Bell', sound: 'bells', color: 0xf5c84c },
    jingle: { title: 'Station ident', sound: 'jingle', color: 0x9c7bff },
  },
  dimLevel: 0.2,
};

export function setupGame(world: World): void {
  configureMedia(CONFIG);
  world.registerSystem(SpeakerSystem).registerSystem(MediaRoomSystem);
}
