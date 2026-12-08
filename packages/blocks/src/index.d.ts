/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export type StarterMode = 'vr' | 'ar' | 'browser';

export interface StarterSummary {
  id: string;
  title: string;
  mode: StarterMode;
  coreLoop: string;
  fits: string[];
  blocks: string[];
  /** World settings merged into iwsdk.config.json (xr.mode, features, render, ...). */
  world: Record<string, unknown>;
  features: string[];
}

export interface PlanResult {
  request: string;
  /** null when no starter fits: scaffold with --target and feature flags instead. */
  starter: string | null;
  mode: StarterMode | null;
  extraBlocks: string[];
  theme: string | null;
  time: string | null;
  room: string | null;
  floor: string | null;
  notes: string[];
  steps: string[];
  hints: { block: string; hint: string }[];
  alternatives: { id: string; title: string; fits: string[] }[];
  assets: string[];
}

export interface ApplyStarterResult {
  command: 'use';
  starter: string;
  blocks: string[];
  next: string[];
  report: {
    written: string[];
    kept: string[];
    removed: string[];
    patched: string[];
    config: string[];
    sceneNodes: string[];
    manual: string[];
  };
  tags: { tag: string; block: string; present: number; min: number; level: string }[];
}

export class BlocksError extends Error {}

export function listStarters(): StarterSummary[];
export function getStarter(id: string): StarterSummary | null;
export function plan(request: string): PlanResult;
export function applyStarter(dir: string, id: string, options?: { force?: boolean }): ApplyStarterResult;
export function recordPlan(dir: string, request: string, starter: string | null): void;
