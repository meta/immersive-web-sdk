/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Vector3, type World } from '@iwsdk/core';
import { preservingMatrices } from '../read-only-bounds.js';
import { computeDigest } from './digest.js';
import { ClockSession } from './evaluator.js';
import { parseTrace, parseUntil } from './grammar.js';
import type { TraceAst, UntilAst } from './grammar.js';
import type { BuiltinEntity, EntityRef } from './grammar.js';
import {
  ClockFailure,
  isPresenting,
  objectOf,
  resolveEntity,
} from './resolve.js';
import type {
  ClockError,
  ClockFacts,
  ClockFinishResult,
  ClockFrameResult,
  ClockPrepareRequest,
  ClockPrepareResult,
  IwsdkClockRuntime,
} from './types.js';

const EMPTY_FINISH: ClockFinishResult = {
  unmet: [],
  trace: [],
  ecs: { changes: [], created: 0, destroyed: 0 },
};

/**
 * {@link IwsdkClockRuntime} over one World, created by `MCPRuntime`.
 *
 * @category Runtime
 */
export class ClockRuntime implements IwsdkClockRuntime {
  readonly version = 1 as const;
  private readonly sessions = new Map<number, ClockSession>();
  private nextHandle = 1;

  constructor(private readonly world: World) {}

  prepare(req: ClockPrepareRequest): ClockPrepareResult {
    try {
      const until = Array.isArray(req?.until) ? req.until : [];
      const trace = Array.isArray(req?.trace) ? req.trace : [];
      const untilAsts: UntilAst[] = until.map((text, index) => {
        const parsed = parseUntil(text);
        if (!parsed.ok) {
          throw Object.assign(
            new ClockFailure('clock_bad_condition', parsed.message),
            { until: index },
          );
        }
        return parsed.value;
      });
      const traceAsts: TraceAst[] = trace.map((text, index) => {
        const parsed = parseTrace(text);
        if (!parsed.ok) {
          throw Object.assign(
            new ClockFailure('clock_bad_condition', parsed.message),
            { trace: index },
          );
        }
        return parsed.value;
      });
      const session = ClockSession.compile(
        this.world,
        {
          until,
          trace,
          allowUnloaded: req.allowUnloaded === true,
          lastInput: typeof req.lastInput === 'string' ? req.lastInput : null,
        },
        untilAsts,
        traceAsts,
      );
      const handle = this.nextHandle++;
      this.sessions.set(handle, session);
      return { ok: true, handle };
    } catch (error) {
      return { ok: false, error: toClockError(error) };
    }
  }

  start(handle: number, facts: ClockFacts): void {
    try {
      this.sessions.get(handle)?.start(normalizeFacts(facts));
    } catch (error) {
      console.warn('[IWSDK] clock start failed:', error);
    }
  }

  afterFrame(handle: number, facts: ClockFacts): ClockFrameResult {
    const session = this.sessions.get(handle);
    if (!session) {
      return { stop: null };
    }
    try {
      return session.afterFrame(normalizeFacts(facts));
    } catch (error) {
      return {
        stop: null,
        conditionError: {
          message: `clock evaluator failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      };
    }
  }

  finish(handle: number): ClockFinishResult {
    const session = this.sessions.get(handle);
    if (!session) {
      return EMPTY_FINISH;
    }
    try {
      return session.finish();
    } catch {
      return EMPTY_FINISH;
    }
  }

  release(handle: number): void {
    this.sessions.delete(handle);
  }

  digest(): string {
    return computeDigest(this.world);
  }

  afterCommand(): void {
    this.world.scene?.updateMatrixWorld(true);
  }

  /**
   * The rig-space position (the space `xr` commands use: the player rig's local frame) of an entity reference
   * written in an `xr` command: `#12` or a built-in (`player`, `headset`/`head`, `controller-*`, `hand-*`). The dev
   * bridge resolves these once, when the command is sent; plain names are left to IWER, which follows them live.
   */
  rigPosition(
    text: string,
  ):
    | { ok: true; position: { x: number; y: number; z: number } }
    | { ok: false; error: ClockError } {
    try {
      const ref = parseXrEntity(String(text));
      if (!ref) {
        throw new ClockFailure(
          'clock_entity_not_found',
          `"${text}" is not an entity reference (#index or a built-in)`,
        );
      }
      const target = resolveEntity(this.world, ref, true);
      const resolved = target.resolve({
        frame: 0,
        timeMs: 0,
        presenting: isPresenting(this.world),
      });
      const entity = resolved.kind === 'entities' ? resolved.entities[0] : null;
      const object = entity ? objectOf(entity) : null;
      if (!object) {
        throw new ClockFailure(
          'clock_entity_not_found',
          `${text} has no 3D object to take a position from`,
        );
      }
      // Read-only: the matrices refreshed to measure are put back.
      const position = preservingMatrices(this.world.scene, () => {
        object.updateWorldMatrix(true, false);
        const p = new Vector3().setFromMatrixPosition(object.matrixWorld);
        const rig = this.world.player;
        if (rig) {
          rig.updateWorldMatrix(true, false);
          rig.worldToLocal(p);
        }
        return p;
      });
      return {
        ok: true,
        position: { x: position.x, y: position.y, z: position.z },
      };
    } catch (error) {
      return { ok: false, error: toClockError(error) };
    }
  }

  /**
   * Draw the current, frozen state the way the render loop's draw step does
   * (`renderer.render(scene, camera)`; in XR with the last XR frame's camera),
   * without running systems, ticking the timer or counting a drawn frame. The
   * Node runtime calls it at the end of an advance that captures (the stop
   * frame may be undrawn: on-demand rendering) and then reads the canvas.
   *
   * It is a real draw, with everything a draw does: render callbacks
   * (`onBeforeRender`, …) run and matrices are refreshed, as in the render
   * step. That is part of the run: which frames are drawn is decided by the
   * advance's `--capture` (the journal records it), not by whether images are
   * written. One read calls it: `browser screenshot`, when the page changed
   * since its last image. In emulated AR the synthetic room is drawn behind
   * the app, as the emulator does after the app's frame callbacks. False
   * without a renderer. A throw from the draw (a render
   * callback) propagates: the runtime reports it as an app error of the
   * advance, as a throw in the render step would be.
   */
  redraw(): boolean {
    const { renderer, scene, camera } = this.world as Partial<World>;
    if (
      !renderer ||
      !scene ||
      !camera ||
      typeof renderer.render !== 'function'
    ) {
      return false;
    }
    renderer.render(scene, camera);
    const { IWER_DEVICE: device } = globalThis as { IWER_DEVICE?: Emulator };
    const blendMode = device?.activeSession?.environmentBlendMode;
    if (blendMode && blendMode !== 'opaque') {
      device?.sem?.draw?.();
    }
    return true;
  }
}

/** The parts of the page's IWER device that a redraw uses. */
interface Emulator {
  activeSession?: { environmentBlendMode: string };
  sem?: { draw?(): void };
}

const XR_BUILTINS: Record<string, BuiltinEntity> = {
  player: 'player',
  headset: 'headset',
  head: 'headset',
  'controller-left': 'controller-left',
  'controller-right': 'controller-right',
  'hand-left': 'hand-left',
  'hand-right': 'hand-right',
};

/** `#12` or a built-in, as written in an `xr` position or target. */
function parseXrEntity(text: string): EntityRef | null {
  const t = text.trim();
  const index = /^#(\d+)$/.exec(t);
  if (index) {
    return { kind: 'index', index: Number(index[1]), text: t };
  }
  const builtin = XR_BUILTINS[t];
  return builtin ? { kind: 'builtin', name: builtin, text: t } : null;
}

function toClockError(error: unknown): ClockError {
  if (error instanceof ClockFailure) {
    const located = error as ClockFailure & { until?: number; trace?: number };
    return {
      code: error.code,
      message: error.message,
      ...(located.until !== undefined ? { until: located.until } : {}),
      ...(located.trace !== undefined ? { trace: located.trace } : {}),
    };
  }
  return {
    code: 'clock_bad_condition',
    message: error instanceof Error ? error.message : String(error),
  };
}

function normalizeFacts(facts: ClockFacts): ClockFacts {
  return {
    frame: Number(facts?.frame ?? 0),
    timeMs: Number(facts?.timeMs ?? 0),
    ready: facts?.ready === true,
    quiet: facts?.quiet === true,
    inputsDone: Array.isArray(facts?.inputsDone) ? facts.inputsDone : [],
    pendingInputs: Array.isArray(facts?.pendingInputs)
      ? facts.pendingInputs
      : [],
    audioStarts: Number(facts?.audioStarts ?? 0),
    errors: Array.isArray(facts?.errors) ? facts.errors : [],
    logs: Array.isArray(facts?.logs) ? facts.logs : [],
  };
}
