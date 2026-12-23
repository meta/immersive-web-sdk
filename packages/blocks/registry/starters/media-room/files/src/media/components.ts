/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, Types } from '@iwsdk/core';

/**
 * A pressable speaker. Put it on a scene node next to AudioSource,
 * RayInteractable and PokeInteractable; `track` picks the entry in
 * CONFIG.tracks (title, color, synthesized sound).
 */
export const Speaker = createComponent(
  'Speaker',
  {
    track: { type: Types.String, default: '' },
  },
  'Pressable speaker that plays its AudioSource and shows its playback mode',
);

/** Playback state of a speaker (a Playback object); added by SpeakerSystem. */
export const SpeakerPlayback = createComponent('SpeakerPlayback', {
  state: { type: Types.Object, default: null },
});

/** Marks the entity that plays the remote's click; added by MediaRoomSystem. */
export const UiSound = createComponent('UiSound', {});

/** Light level while the lights are up; added by MediaRoomSystem. */
export const RoomLight = createComponent('RoomLight', {
  base: { type: Types.Float32, default: 1 },
});
