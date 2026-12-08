/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SoundId } from './synth.js';

export interface TrackConfig {
  title: string;
  /** Synthesized sound used when the speaker's AudioSource src is empty. */
  sound: SoundId;
  /** Accent color (ring, label, playlist). */
  color: number;
}

export interface MediaConfig {
  title: string;
  film: {
    title: string;
    /** Length of the looping film in seconds. */
    seconds: number;
    /** Title cards shown in turn over the film. */
    cards: string[];
  };
  /** Keyed by the Speaker component's `track` field in the scene. */
  tracks: Record<string, TrackConfig>;
  /** Light level while dimmed (fraction of the authored intensity). */
  dimLevel: number;
}

/** What the layers and panels show about one speaker. */
export interface SpeakerView {
  slot: number;
  title: string;
  color: number;
  mode: string;
  maxInstances: number;
  /** Voices sounding now, as the playback mode allows. */
  voices: number;
  plays: number;
  /** Progress of the newest voice, 0..1. */
  progress: number;
  /** Last press result: 'playing', 'restarted', 'crossfaded', 'voice 2', 'ignored'. */
  event: string;
  /** Seconds since the last press. */
  eventAge: number;
}

/** Plain-language summary of each AudioSource playbackMode, shown on labels. */
export const MODE_INFO: Record<string, { name: string; help: string }> = {
  restart: { name: 'RESTART', help: 'Press again: cuts off, starts over' },
  'fade-restart': { name: 'FADE RESTART', help: 'Press again: fades out, starts over' },
  overlap: { name: 'OVERLAP', help: 'Press again: layers another copy' },
  ignore: { name: 'IGNORE', help: 'Presses while playing are ignored' },
};

/** Shared state between the speaker system, the layers and the panels. */
export const media = {
  config: null as MediaConfig | null,
  speakers: [] as SpeakerView[],
  /** Slot of the speaker pressed last, or -1. */
  nowPlaying: -1,
  film: { time: 0, playing: true },
  lightsDimmed: false,
};

export function configureMedia(config: MediaConfig): void {
  media.config = config;
}

export function requireConfig(): MediaConfig {
  if (!media.config) throw new Error('configureMedia(CONFIG) must run before the media systems register');
  return media.config;
}

export const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
