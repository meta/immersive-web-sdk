/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Agent time: Web Audio on the virtual clock.
 *
 * The @iwer/native audio prelude reads its clock from memory the native render thread writes (`shared`: the
 * rendered frame, the applied batch, the state; `params`: the computed AudioParam values) and learns that a source
 * ended, or that a state change took effect, from native events. The render thread runs on real time (the null
 * output on a host), between advances too, so on agent time all of that followed the wall clock.
 *
 * Here the runtime answers those reads itself, from the page's virtual time, without touching the prelude or the
 * addon (it wraps the natives the prelude calls, like native-ordering.ts):
 * - `createContext` returns views whose reads are computed: `currentTime` is the virtual time the context has been
 *   running, in 128-frame render quanta (frozen between advances, stopped while suspended or closed); AudioParam
 *   reads evaluate the param's automation (a port of runtime/audio/src/param.cpp) at that time. The sample rate of
 *   a context without an explicit one is 48 kHz, not the device's.
 * - Every control batch the prelude submits still goes to the native graph (it keeps rendering, to the null
 *   output), and the runtime follows the same batch: sources, buffers, loop settings, playback rate and detune
 *   automation, start/stop times, state requests.
 * - A scheduled source's `ended` is a virtual timer at the context time it ends: its stop time, or for a buffer
 *   source the time its playhead leaves the buffer (offset, duration, loop region, playback rate × 2^(detune/1200),
 *   integrated per render quantum when automated). A looping source without a duration ends only at its stop time.
 * - A state request (resume/suspend/close) takes effect when submitted and is acknowledged in the next settle; a
 *   new context is running from its creation, acknowledged the same way. The native `ended` and state events are
 *   dropped.
 * - `getOutputTimestamp()` reports the virtual context time and `performance.now()`; the latencies are the null
 *   output's (192 and 384 frames).
 *
 * What still follows the native renderer: the audio samples themselves (AnalyserNode data). OfflineAudioContext
 * keeps its native clock; its render is an op, and its events are delivered with the render's completion.
 */
import type { Realm } from './realm.js';

type AnyFn = (...args: unknown[]) => unknown;
type EventList = Array<number | string | null>;
type Op = ReturnType<Realm['beginOp']>;
export type AudioStartListener = (
  node: string,
  contextTime: number,
  timeMs: number,
) => void;

// Mirrors of web/audio/src/protocol.ts (protocol version 1).
const PROTOCOL_VERSION = 1;
const OP_CREATE_NODE = 1;
const OP_RELEASE_NODE = 6;
const OP_PARAM_EVENT = 7;
const OP_PARAM_CANCEL = 8;
const OP_SET_PROP = 9;
const OP_SET_BUFFER = 10;
const OP_START = 11;
const OP_STOP = 12;
const OP_PERIODIC_WAVE = 13;
const OP_CONTEXT_STATE = 14;
const ARG_COUNT: Record<number, number> = {
  1: 10,
  2: 4,
  3: 3,
  4: 4,
  5: 3,
  6: 1,
  7: 7,
  8: 3,
  9: 3,
  10: 2,
  11: 4,
  12: 2,
  13: 3,
  14: 2,
  15: 2,
};
const EV_ENDED = 1;
const EV_STATE = 2;
const EV_RENDER_DONE = 3;
const EV_DECODE_DONE = 4;
const EV_DECODE_ERROR = 5;
const NODE_BUFFER_SOURCE = 2;
const NODE_OSCILLATOR = 3;
const NODE_CONSTANT_SOURCE = 4;
const SOURCE_NODE_NAMES: Record<number, string> = {
  [NODE_BUFFER_SOURCE]: 'AudioBufferSourceNode',
  [NODE_OSCILLATOR]: 'OscillatorNode',
  [NODE_CONSTANT_SOURCE]: 'ConstantSourceNode',
};
const PROP_LOOP = 10;
const PROP_LOOP_START = 11;
const PROP_LOOP_END = 12;
const STATE_SUSPENDED = 0;
const STATE_RUNNING = 1;
const STATE_CLOSED = 2;

const QUANTUM = 128;
/** The rate of a context created without one (the device's rate would depend on the host). */
export const AGENT_SAMPLE_RATE = 48_000;
/** The null output's burst (runtime/audio/src/output_null.cpp): baseLatency 1 burst, outputLatency 2. */
const NULL_BURST = 192;
/** Automated playback rates are integrated per quantum up to this far ahead, then checked again. */
const HORIZON_S = 30;

/** Default value of each AudioParam slot, per node type, in slot order (web/audio/src/nodes.ts). */
const PARAM_DEFAULTS: Record<number, number[]> = {
  1: [1], // Gain.gain
  2: [1, 0], // AudioBufferSource.playbackRate, detune
  3: [440, 0], // Oscillator.frequency, detune
  4: [1], // ConstantSource.offset
  5: [0], // StereoPanner.pan
  6: [0, 0, 0, 1, 0, 0], // Panner.position, orientation
  7: [350, 0, 1, 0], // BiquadFilter.frequency, detune, Q, gain
  8: [0], // Delay.delayTime
};
/** AudioListener slots 0..8: position, forward, up. */
const LISTENER_DEFAULTS = [0, 0, 0, 0, 0, -1, 0, 1, 0];

// ---- AudioParam automation (runtime/audio/src/param.cpp, ported) ----------------------------------------------

const K_SET_VALUE = 0;
const K_LINEAR = 1;
const K_EXP = 2;
const K_TARGET = 3;
const K_CURVE = 4;
const MAX_EVENTS = 512;
const f32 = Math.fround;

interface ParamEvent {
  type: number;
  time: number;
  value: number;
  timeConstant: number;
  duration: number;
  curve: Float32Array | null;
  cutTime: number;
  cutValue: number;
  insertTime: number;
  t0: number;
  v0: number;
  frozen: boolean;
}

function targetSettled(remaining: number, target: number): boolean {
  return Math.abs(remaining) <= Math.max(Math.abs(target) * 1e-7, 1e-10);
}
function isRamp(e: ParamEvent): boolean {
  return e.type === K_LINEAR || e.type === K_EXP;
}
function curveValue(e: ParamEvent, t: number): number {
  const c = e.curve;
  const n = c ? c.length : 0;
  if (!c || n === 0) {
    return e.value;
  }
  if (t >= e.cutTime) {
    return e.cutValue;
  }
  if (t >= e.time + e.duration || e.duration <= 0) {
    return c[n - 1]!;
  }
  if (n === 1) {
    return c[0]!;
  }
  let pos = ((t - e.time) / e.duration) * (n - 1);
  if (pos < 0) {
    pos = 0;
  }
  const k = Math.floor(pos);
  if (k >= n - 1) {
    return c[n - 1]!;
  }
  const frac = pos - k;
  return f32(c[k]! + (c[k + 1]! - c[k]!) * frac);
}
function rampValue(e: ParamEvent, t: number): number {
  const t1 = e.time;
  if (t >= t1 || t1 <= e.t0) {
    return e.value;
  }
  let f = (t - e.t0) / (t1 - e.t0);
  if (f < 0) {
    f = 0;
  }
  if (e.type === K_LINEAR) {
    return f32(e.v0 + (e.value - e.v0) * f);
  }
  if (e.v0 === 0 || e.v0 < 0 !== e.value < 0) {
    return e.v0;
  }
  return f32(e.v0 * Math.pow(e.value / e.v0, f));
}

/** One AudioParam's automation timeline, evaluated at context times. */
export class ParamTimeline {
  readonly defaultValue: number;
  private initial: number;
  private events: ParamEvent[] = [];

  constructor(defaultValue: number) {
    this.defaultValue = f32(defaultValue);
    this.initial = this.defaultValue;
  }

  private upperBound(t: number): number {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid]!.time <= t) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  private endTime(k: number): number {
    const e = this.events[k]!;
    return e.type === K_CURVE
      ? Math.min(e.time + e.duration, e.cutTime)
      : e.time;
  }

  private endValue(k: number): number {
    const e = this.events[k]!;
    if (e.type === K_CURVE) {
      return curveValue(e, this.endTime(k));
    }
    if (e.type === K_TARGET) {
      return this.stateAt(k, e.time);
    }
    return e.value;
  }

  private stateAt(k: number, t: number): number {
    const e = this.events[k]!;
    if (e.type === K_TARGET) {
      if (e.timeConstant <= 0) {
        return e.value;
      }
      const dt = t - e.time;
      if (dt <= 0) {
        return e.v0;
      }
      const rem = (e.v0 - e.value) * Math.exp(-dt / e.timeConstant);
      return targetSettled(rem, e.value) ? e.value : f32(e.value + rem);
    }
    if (e.type === K_CURVE) {
      return curveValue(e, t);
    }
    return e.value;
  }

  private computeOne(k: number): void {
    const e = this.events[k]!;
    if (e.frozen) {
      return;
    }
    if (isRamp(e)) {
      if (k === 0) {
        e.t0 = e.insertTime;
        e.v0 = this.initial;
      } else if (this.events[k - 1]!.type === K_TARGET) {
        e.t0 = Math.max(this.events[k - 1]!.time, e.insertTime);
        e.v0 = this.stateAt(k - 1, e.t0);
      } else {
        e.t0 = this.endTime(k - 1);
        e.v0 = this.endValue(k - 1);
      }
    } else if (e.type === K_TARGET) {
      e.v0 = k === 0 ? this.initial : this.stateAt(k - 1, e.time);
    }
  }

  private recompute(from = 0): void {
    for (let k = from; k < this.events.length; k++) {
      this.computeOne(k);
    }
  }

  private recomputeLocal(from: number): void {
    for (let k = from; k < this.events.length; k++) {
      this.computeOne(k);
      if (k > from && this.events[k]!.type !== K_TARGET) {
        break;
      }
    }
  }

  /** The param's value at context time `t` (the value the render thread publishes for the quantum at `t`). */
  valueAt(t: number): number {
    const next = this.upperBound(t);
    let v: number;
    const r = this.events[next];
    if (r && isRamp(r) && t >= r.t0) {
      v = rampValue(r, t);
    } else if (next === 0) {
      v = this.initial;
    } else {
      v = this.stateAt(next - 1, t);
    }
    return Number.isNaN(v) ? this.defaultValue : v;
  }

  /** The value is the same at every time from `t` on. */
  constantFrom(t: number): boolean {
    const n = this.events.length;
    if (n === 0) {
      return true;
    }
    const last = this.events[n - 1]!;
    if (this.endTime(n - 1) > t) {
      return false;
    }
    if (last.type === K_TARGET && last.timeConstant > 0) {
      const rem =
        (last.v0 - last.value) * Math.exp(-(t - last.time) / last.timeConstant);
      return t > last.time && targetSettled(rem, last.value);
    }
    return true;
  }

  insert(
    type: number,
    time: number,
    value: number,
    extra: number,
    insertTime: number,
    curve: Float32Array | null,
  ): void {
    const e: ParamEvent = {
      type,
      time,
      value: f32(value),
      timeConstant: type === K_TARGET ? extra : 0,
      duration: type === K_CURVE ? extra : 0,
      curve,
      cutTime: Infinity,
      cutValue: 0,
      insertTime,
      t0: 0,
      v0: 0,
      frozen: false,
    };
    const idx = this.upperBound(time);
    const events = this.events;
    if (idx > 0 && events[idx - 1]!.time === time) {
      const prev = events[idx - 1]!;
      if (e.type === K_SET_VALUE && prev.type === K_SET_VALUE) {
        prev.value = e.value;
        this.recomputeLocal(idx - 1);
        return;
      }
      if (e.type === K_TARGET && prev.type === K_TARGET) {
        if (prev.frozen) {
          e.v0 = prev.v0;
          e.frozen = true;
        }
        events[idx - 1] = e;
        this.recomputeLocal(idx - 1);
        return;
      }
    }
    if (events.length >= MAX_EVENTS) {
      const r = idx >= 2 ? idx - 1 : Math.min(idx, events.length - 1);
      events[r] = e;
      this.recomputeLocal(r);
      return;
    }
    events.splice(idx, 0, e);
    this.recomputeLocal(idx);
  }

  cancelScheduledValues(t: number, now: number): void {
    const held = this.valueAt(now);
    let keep = 0;
    while (keep < this.events.length && this.events[keep]!.time < t) {
      keep++;
    }
    if (keep > 0) {
      const last = this.events[keep - 1]!;
      if (last.type === K_CURVE && last.time + last.duration > t) {
        keep--;
      }
    }
    this.events.length = keep;
    if (this.events.length === 0 || this.events[0]!.time > now) {
      this.initial = held;
    }
    this.recompute();
  }

  cancelAndHoldAtTime(t: number): void {
    const held = this.valueAt(t);
    const next = this.upperBound(t);
    const r = this.events[next];
    if (r && isRamp(r) && r.t0 <= t) {
      this.events.length = next;
      this.events.push({ ...r, time: t, value: held, frozen: true });
      return;
    }
    this.events.length = next;
    if (next > 0) {
      const prev = this.events[next - 1]!;
      if (prev.type === K_TARGET) {
        this.events.push({
          type: K_SET_VALUE,
          time: t,
          value: held,
          timeConstant: 0,
          duration: 0,
          curve: null,
          cutTime: Infinity,
          cutValue: 0,
          insertTime: 0,
          t0: 0,
          v0: 0,
          frozen: false,
        });
      } else if (prev.type === K_CURVE && t < prev.time + prev.duration) {
        prev.cutTime = t;
        prev.cutValue = held;
      }
    }
    this.recompute();
  }

  /** Drops the events before the last one at or before `now` (it defines the current state). */
  prune(now: number): void {
    const firstFuture = this.upperBound(now);
    if (firstFuture < 2) {
      return;
    }
    const drop = firstFuture - 1;
    this.events[drop]!.frozen = true;
    this.events.splice(0, drop);
  }
}

// ---- contexts and sources -------------------------------------------------------------------------------------

interface BufferInfo {
  length: number;
  sampleRate: number;
}

/** Where a buffer source's playhead is (buffer frames) at context time `t`. */
interface Progress {
  t: number;
  pos: number;
  played: number;
  positioned: boolean;
  entered: boolean;
  startFrame: number;
}

interface Source {
  id: number;
  type: number;
  slot: number;
  started: boolean;
  startAt: number;
  offset: number;
  duration: number;
  stopAt: number;
  buffer: BufferInfo | null;
  /** Context time the buffer was set, when it was set after the start. */
  bufferAt: number;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  progress: Progress;
  ended: boolean;
  timer: { cancel(): void } | null;
}

class VirtualContext {
  readonly slots = new Map<number, ParamTimeline>();
  readonly sources = new Map<number, Source>();
  /** Param slot -> the buffer source whose playbackRate/detune it is. */
  readonly rateSlots = new Map<number, Source>();
  state = STATE_RUNNING;
  /** Context seconds rendered before `sinceMs`. */
  accSec = 0;
  /** Page time (ms) the context last started running. */
  sinceMs: number;
  /** The last batch submitted (the prelude's AppliedSeq). */
  seq = 0;
  readonly shared: Float64Array;
  readonly params: Float32Array;

  constructor(
    readonly id: number,
    readonly sampleRate: number,
    nativeShared: Float64Array,
    nativeParams: Float32Array,
    private readonly nowMs: () => number,
  ) {
    this.sinceMs = nowMs();
    for (let k = 0; k < LISTENER_DEFAULTS.length; k++) {
      this.slots.set(k, new ParamTimeline(LISTENER_DEFAULTS[k]!));
    }
    // The prelude only indexes these (core.ts, context.ts, param.ts); every read is computed from virtual time.
    this.shared = new Proxy(nativeShared, {
      get: (target, prop) => {
        if (typeof prop !== 'string') {
          return Reflect.get(target, prop);
        }
        switch (prop) {
          case '0': // Frame
            return this.frame();
          case '1': // State
            return this.state;
          case '2': // AppliedSeq
            return this.seq;
          case '3': // BaseLatency
            return NULL_BURST / this.sampleRate;
          case '4': // OutputLatency
            return (2 * NULL_BURST) / this.sampleRate;
          case '5': // TsContextTime
            return this.time();
          case '6': // TsMonotonicMs
            return this.nowMs();
          case '7': // Xruns
          case '8': // Load
          case '9': // Paused
            return 0;
          default:
            return Reflect.get(target, prop);
        }
      },
    });
    this.params = new Proxy(nativeParams, {
      get: (target, prop) => {
        if (typeof prop === 'string') {
          const slot = Number(prop);
          if (Number.isInteger(slot)) {
            const timeline = this.slots.get(slot);
            return timeline ? timeline.valueAt(this.time()) : 0;
          }
        }
        return Reflect.get(target, prop);
      },
    });
  }

  /** Context seconds rendered by page time `ms` (not rounded to quanta). */
  exact(ms = this.nowMs()): number {
    return this.state === STATE_RUNNING
      ? this.accSec + (ms - this.sinceMs) / 1000
      : this.accSec;
  }

  /** Frames rendered: whole quanta (what `currentTime` reads, × sampleRate). */
  frame(): number {
    return (
      Math.floor((this.exact() * this.sampleRate) / QUANTUM + 1e-6) * QUANTUM
    );
  }

  /** `currentTime`. */
  time(): number {
    return this.frame() / this.sampleRate;
  }

  /** Page time (ms) at which this running context reaches context time `t`. */
  msAt(t: number): number {
    return this.sinceMs + (t - this.accSec) * 1000;
  }

  timeline(slot: number): ParamTimeline {
    let timeline = this.slots.get(slot);
    if (!timeline) {
      timeline = new ParamTimeline(0);
      this.slots.set(slot, timeline);
    }
    return timeline;
  }
}

function newSource(id: number, type: number, slot: number): Source {
  return {
    id,
    type,
    slot,
    started: false,
    startAt: 0,
    offset: 0,
    duration: -1,
    stopAt: Infinity,
    buffer: null,
    bufferAt: -Infinity,
    loop: false,
    loopStart: 0,
    loopEnd: 0,
    progress: {
      t: 0,
      pos: 0,
      played: 0,
      positioned: false,
      entered: false,
      startFrame: 0,
    },
    ended: false,
    timer: null,
  };
}

/**
 * Installs the virtual audio clock on an agent-time realm's audio natives, and the audio ops: a decode is an op from
 * its request to its completion event, an offline render from `startRendering` to its completion.
 */
export class VirtualAudio {
  private readonly contexts = new Map<number, VirtualContext>();
  private readonly buffers = new Map<number, BufferInfo>();
  /** Offline renders in progress: their events are delivered with the completion, as one op. */
  private readonly renders = new Map<number, Op>();
  private readonly decodes = new Map<number, Op>();
  private handler: AnyFn | null = null;

  constructor(
    private readonly realm: Realm,
    private readonly audio: Record<string, unknown>,
    /** A source started (the report's `audio`, the `audio started` condition): its node, start time and page time. */
    private readonly onSourceStart?: AudioStartListener,
  ) {}

  install(): void {
    const audio = this.audio;
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const wrap = (name: string, make: (original: AnyFn) => AnyFn): void => {
      const original = audio[name];
      if (typeof original === 'function') {
        audio[name] = make(original as AnyFn);
      }
    };
    const now = () => this.realm.time.now();
    this.installEvents(wrap);
    if (audio.protocolVersion !== PROTOCOL_VERSION) {
      // An addon this code does not know (the prelude refuses it too): leave the clock alone.
      return;
    }
    wrap(
      'createContext',
      (original) =>
        function createContext(this: unknown, ...args: unknown[]) {
          if (args[0] !== 0) {
            return original.apply(this, args);
          }
          const rate = Number(args[1]) > 0 ? args[1] : AGENT_SAMPLE_RATE;
          const created = original.call(
            this,
            0,
            rate,
            args[2],
            args[3],
            args[4],
          ) as [number, number, Float64Array, Float32Array];
          return self.createContext(created);
        },
    );
    wrap(
      'releaseContext',
      (original) =>
        function releaseContext(this: unknown, ...args: unknown[]) {
          const ctx = self.contexts.get(Number(args[0]));
          if (ctx) {
            for (const s of ctx.sources.values()) {
              s.timer?.cancel();
            }
            self.contexts.delete(ctx.id);
          }
          return original.apply(this, args);
        },
    );
    wrap(
      'submit',
      (original) =>
        function submit(this: unknown, ...args: unknown[]) {
          const seq = original.apply(this, args);
          const ctx = self.contexts.get(Number(args[0]));
          if (ctx) {
            ctx.seq = Number(seq);
            self.follow(ctx, args[1] as Float64Array, Number(args[2]));
          }
          return seq;
        },
    );
    wrap(
      'createBuffer',
      (original) =>
        function createBuffer(this: unknown, ...args: unknown[]) {
          const created = original.apply(this, args) as [number, ...unknown[]];
          self.buffers.set(created[0], {
            length: Number(args[1]),
            sampleRate: Number(args[2]),
          });
          return created;
        },
    );
    wrap(
      'takeBuffer',
      (original) =>
        function takeBuffer(this: unknown, ...args: unknown[]) {
          const taken = original.apply(this, args) as
            | [number, number, number, number, ...unknown[]]
            | null;
          if (taken) {
            self.buffers.set(taken[0], {
              length: taken[2],
              sampleRate: taken[3],
            });
          }
          return taken;
        },
    );
    wrap(
      'releaseBuffer',
      (original) =>
        function releaseBuffer(this: unknown, ...args: unknown[]) {
          self.buffers.delete(Number(args[0]));
          return original.apply(this, args);
        },
    );
    wrap(
      'outputTimestamp',
      (original) =>
        function outputTimestamp(this: unknown, ...args: unknown[]) {
          const ctx = self.contexts.get(Number(args[0]));
          return ctx ? [ctx.time(), now()] : original.apply(this, args);
        },
    );
    // AudioContext converts output timestamps with nowMs() - performance.now(): both virtual, so no offset.
    wrap(
      'nowMs',
      () =>
        function nowMs() {
          return now();
        },
    );
  }

  /** Decodes and offline renders as ops; native events filtered (the virtual clock replaces `ended` and state). */
  private installEvents(
    wrap: (name: string, make: (original: AnyFn) => AnyFn) => void,
  ): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    wrap(
      'decode',
      (original) =>
        function decode(this: unknown, ...args: unknown[]) {
          const requestId = Number(args[2]);
          const op = self.realm.beginOp('decode');
          self.decodes.set(requestId, op);
          try {
            return original.apply(this, args);
          } catch (error) {
            self.decodes.delete(requestId);
            op.finish();
            throw error;
          }
        },
    );
    wrap(
      'startRendering',
      (original) =>
        function startRendering(this: unknown, ...args: unknown[]) {
          const id = Number(args[0]);
          const op = self.realm.beginOp('other');
          let started = false;
          try {
            started = Boolean(original.apply(this, args));
          } finally {
            if (started) {
              self.renders.set(id, op);
            } else {
              op.finish();
            }
          }
          return started;
        },
    );
    wrap(
      'setEventHandler',
      (original) =>
        function setEventHandler(this: unknown, fn: unknown) {
          if (typeof fn !== 'function') {
            self.handler = null;
            return original.call(this, fn);
          }
          self.handler = fn as AnyFn;
          return original.call(this, (events: EventList) =>
            self.onNative(events),
          );
        },
    );
    wrap(
      'poll',
      (original) =>
        function poll(this: unknown, ...args: unknown[]) {
          const events = original.apply(this, args) as EventList | undefined;
          if (!events || !self.handler) {
            return events;
          }
          // Route polled events like pushed ones (ordered, filtered); nothing is returned to the prelude directly.
          self.onNative(events);
          return undefined;
        },
    );
  }

  private createContext(
    created: [number, number, Float64Array, Float32Array],
  ): unknown[] {
    const [id, sampleRate, shared, params] = created;
    const ctx = new VirtualContext(id, sampleRate, shared, params, () =>
      this.realm.time.now(),
    );
    this.contexts.set(id, ctx);
    // A new AudioContext starts rendering at once (no autoplay gate in this runtime); `running` arrives as a task.
    this.queueEvents(EV_STATE, id, STATE_RUNNING, 0, null);
    return [id, sampleRate, ctx.shared, ctx.params];
  }

  /** Native events: decodes and offline renders as ops; realtime `ended` and state events are replaced. */
  private onNative(events: EventList): void {
    const rest: EventList = [];
    for (let i = 0; i + 4 < events.length; i += 5) {
      const type = events[i] as number;
      const ctxId = events[i + 1] as number;
      const a = events[i + 2] as number;
      const record = events.slice(i, i + 5);
      if (type === EV_DECODE_DONE || type === EV_DECODE_ERROR) {
        const op = this.decodes.get(a);
        if (op) {
          this.decodes.delete(a);
          op.push(() => this.handler?.(record));
          op.finish();
          continue;
        }
      } else if (this.contexts.has(ctxId)) {
        if (type === EV_ENDED || type === EV_STATE) {
          continue;
        }
      } else {
        const render = this.renders.get(ctxId);
        if (render) {
          render.push(() => this.handler?.(record));
          if (type === EV_RENDER_DONE) {
            this.renders.delete(ctxId);
            render.finish();
          }
          continue;
        }
      }
      rest.push(...record);
    }
    if (rest.length > 0) {
      this.queueEvents(...rest);
    }
  }

  /** Delivers synthesized or passed-through events to the prelude in the next settle. */
  private queueEvents(...events: EventList): void {
    const op = this.realm.beginOp('other');
    op.push(() => this.handler?.(events));
    op.finish();
  }

  /** Follows one control batch (already accepted by the native side). */
  private follow(ctx: VirtualContext, w: Float64Array, count: number): void {
    let i = 0;
    while (i < count) {
      const op = w[i]!;
      const argc = ARG_COUNT[op];
      if (argc === undefined) {
        return;
      }
      const a = i + 1;
      let extra = 0;
      if (op === OP_PARAM_EVENT) {
        extra = w[a + 6]!;
      } else if (op === OP_PERIODIC_WAVE) {
        extra = 2 * w[a + 2]!;
      }
      switch (op) {
        case OP_CREATE_NODE:
          this.createNode(ctx, w[a]!, w[a + 1]!, w[a + 2]!);
          break;
        case OP_RELEASE_NODE: {
          const s = ctx.sources.get(w[a]!);
          if (s) {
            s.timer?.cancel();
            ctx.sources.delete(s.id);
            ctx.rateSlots.delete(s.slot);
            ctx.rateSlots.delete(s.slot + 1);
          }
          break;
        }
        case OP_PARAM_EVENT: {
          const slot = w[a]!;
          const s = this.syncRateOwner(ctx, slot);
          const kind = w[a + 1]!;
          const curve =
            kind === K_CURVE
              ? Float32Array.from(w.subarray(a + 7, a + 7 + extra))
              : null;
          const timeline = ctx.timeline(slot);
          timeline.insert(
            kind,
            w[a + 2]!,
            w[a + 3]!,
            w[a + 4]!,
            w[a + 5]!,
            curve,
          );
          timeline.prune(ctx.time());
          if (s) {
            this.schedule(ctx, s);
          }
          break;
        }
        case OP_PARAM_CANCEL: {
          const slot = w[a]!;
          const s = this.syncRateOwner(ctx, slot);
          const timeline = ctx.timeline(slot);
          if (w[a + 2] !== 0) {
            timeline.cancelAndHoldAtTime(w[a + 1]!);
          } else {
            timeline.cancelScheduledValues(w[a + 1]!, ctx.time());
          }
          if (s) {
            this.schedule(ctx, s);
          }
          break;
        }
        case OP_SET_PROP: {
          const s = ctx.sources.get(w[a]!);
          const prop = w[a + 1]!;
          if (
            s &&
            (prop === PROP_LOOP ||
              prop === PROP_LOOP_START ||
              prop === PROP_LOOP_END)
          ) {
            this.sync(ctx, s);
            if (prop === PROP_LOOP) {
              s.loop = w[a + 2] !== 0;
            } else if (prop === PROP_LOOP_START) {
              s.loopStart = w[a + 2]!;
            } else {
              s.loopEnd = w[a + 2]!;
            }
            this.schedule(ctx, s);
          }
          break;
        }
        case OP_SET_BUFFER: {
          const s = ctx.sources.get(w[a]!);
          if (s && s.type === NODE_BUFFER_SOURCE) {
            this.sync(ctx, s);
            s.buffer = this.buffers.get(w[a + 1]!) ?? null;
            if (s.started && !s.progress.positioned) {
              s.bufferAt = ctx.time();
            }
            this.schedule(ctx, s);
          }
          break;
        }
        case OP_START: {
          const s = ctx.sources.get(w[a]!);
          if (s && !s.started) {
            s.started = true;
            s.startAt = Math.max(w[a + 1]!, ctx.time());
            s.offset = w[a + 2]!;
            s.duration = w[a + 3]!;
            s.progress.t = s.startAt;
            this.schedule(ctx, s);
            this.onSourceStart?.(
              SOURCE_NODE_NAMES[s.type] ?? 'AudioScheduledSourceNode',
              s.startAt,
              this.realm.time.now(),
            );
          }
          break;
        }
        case OP_STOP: {
          const s = ctx.sources.get(w[a]!);
          if (s && s.started) {
            this.sync(ctx, s);
            s.stopAt = w[a + 1]!;
            this.schedule(ctx, s);
          }
          break;
        }
        case OP_CONTEXT_STATE:
          this.requestState(ctx, w[a]!, w[a + 1]!);
          break;
      }
      i = a + argc + extra;
    }
  }

  private createNode(
    ctx: VirtualContext,
    id: number,
    type: number,
    slot: number,
  ): void {
    const defaults = PARAM_DEFAULTS[type] ?? [];
    for (let k = 0; k < defaults.length; k++) {
      ctx.slots.set(slot + k, new ParamTimeline(defaults[k]!));
    }
    const old = ctx.sources.get(id);
    old?.timer?.cancel();
    ctx.sources.delete(id);
    if (
      type === NODE_BUFFER_SOURCE ||
      type === NODE_OSCILLATOR ||
      type === NODE_CONSTANT_SOURCE
    ) {
      const s = newSource(id, type, slot);
      ctx.sources.set(id, s);
      if (type === NODE_BUFFER_SOURCE) {
        ctx.rateSlots.set(slot, s);
        ctx.rateSlots.set(slot + 1, s);
      }
    }
  }

  private requestState(
    ctx: VirtualContext,
    desired: number,
    requestId: number,
  ): void {
    const nowMs = this.realm.time.now();
    if (ctx.state !== STATE_CLOSED) {
      if (desired === STATE_RUNNING && ctx.state !== STATE_RUNNING) {
        ctx.sinceMs = nowMs;
        ctx.state = STATE_RUNNING;
        for (const s of ctx.sources.values()) {
          this.schedule(ctx, s);
        }
      } else if (desired !== STATE_RUNNING && desired !== ctx.state) {
        ctx.accSec = ctx.exact(nowMs);
        ctx.state = desired === STATE_CLOSED ? STATE_CLOSED : STATE_SUSPENDED;
        for (const s of ctx.sources.values()) {
          s.timer?.cancel();
          s.timer = null;
        }
      }
    }
    this.queueEvents(EV_STATE, ctx.id, ctx.state, requestId, null);
  }

  /** Syncs the buffer source whose rate or detune lives in `slot` (before its automation changes). */
  private syncRateOwner(ctx: VirtualContext, slot: number): Source | null {
    const s = ctx.rateSlots.get(slot);
    if (!s) {
      return null;
    }
    this.sync(ctx, s);
    return s;
  }

  /** Advances a source's playhead to the current context time (what has played can no longer change). */
  private sync(ctx: VirtualContext, s: Source): void {
    if (!s.started || s.ended) {
      return;
    }
    const now = ctx.exact();
    if (s.progress.t < now) {
      s.progress = this.simulate(ctx, s, now, Infinity).progress;
    }
  }

  /** (Re)arms the virtual timer that ends `s`. */
  private schedule(ctx: VirtualContext, s: Source): void {
    s.timer?.cancel();
    s.timer = null;
    if (!s.started || s.ended || ctx.state !== STATE_RUNNING) {
      return;
    }
    this.sync(ctx, s);
    const now = ctx.exact();
    let end = s.stopAt;
    let recheck = Infinity;
    if (s.type === NODE_BUFFER_SOURCE) {
      const r = this.simulate(ctx, s, end, now + HORIZON_S);
      if (r.end !== null) {
        end = Math.min(end, r.end);
      } else if (r.recheck !== null) {
        recheck = r.recheck;
      }
    }
    const due = Math.min(end, recheck);
    if (!Number.isFinite(due)) {
      return;
    }
    const delayMs = Math.max(0, ctx.msAt(due) - this.realm.time.now());
    s.timer = this.realm.time.schedule(delayMs, () => {
      s.timer = null;
      if (s.ended || ctx.state !== STATE_RUNNING || !ctx.sources.has(s.id)) {
        return;
      }
      if (due < end) {
        this.schedule(ctx, s);
        return;
      }
      s.ended = true;
      const handler = this.handler;
      if (handler) {
        this.realm.callAndCheckpoint(() =>
          handler([EV_ENDED, ctx.id, s.id, 0, null]),
        );
      }
    });
  }

  /**
   * Plays buffer source `s` forward from its progress to context time `limit` (as runtime/audio/src/nodes.cpp's
   * BufferSourceNode::process does, per quantum, at k-rate). Returns the time its playhead leaves the buffer (or
   * its duration runs out) if that comes first, or the progress at `limit`. An automated rate is stepped per
   * quantum only up to `horizon`; past it, `recheck` says when to look again.
   */
  private simulate(
    ctx: VirtualContext,
    s: Source,
    limit: number,
    horizon: number,
  ): { end: number | null; progress: Progress; recheck: number | null } {
    const p = { ...s.progress };
    const buffer = s.buffer;
    if (!buffer || buffer.length <= 0 || buffer.sampleRate <= 0) {
      return {
        end: null,
        progress: { ...p, t: Math.max(p.t, limit) },
        recheck: null,
      };
    }
    const sr = ctx.sampleRate;
    const bsr = buffer.sampleRate;
    const len = buffer.length;
    let ls = 0;
    let le = len;
    if (
      s.loop &&
      s.loopStart >= 0 &&
      s.loopEnd > 0 &&
      s.loopStart < s.loopEnd
    ) {
      ls = s.loopStart * bsr;
      le = Math.min(s.loopEnd * bsr, len);
      if (ls >= le) {
        ls = 0;
        le = len;
      }
    }
    const durFrames = s.duration >= 0 ? s.duration * bsr : -1;
    const rate = ctx.timeline(s.slot);
    const detune = ctx.timeline(s.slot + 1);
    let t = Math.max(p.t, s.startAt, s.bufferAt);
    while (t < limit) {
      const q = Math.floor((t * sr) / QUANTUM + 1e-9);
      const qt = (q * QUANTUM) / sr;
      const constant = rate.constantFrom(qt) && detune.constantFrom(qt);
      if (!constant && t >= horizon) {
        p.t = t;
        return { end: null, progress: p, recheck: t };
      }
      const segEnd = constant
        ? limit
        : Math.min(limit, ((q + 1) * QUANTUM) / sr);
      const r = rate.valueAt(qt) * Math.pow(2, detune.valueAt(qt) / 1200);
      if (!p.positioned) {
        let off = Math.max(0, s.offset) * bsr;
        if (off > len) {
          off = len;
        }
        if (s.loop && r >= 0 && off >= le) {
          off = le;
        }
        p.pos = off;
        p.startFrame = off;
        if (r < 0 && off === 0) {
          p.pos = len - 1;
        }
        p.entered = r < 0 || (off < le && off >= ls);
        p.positioned = true;
      }
      const v = r * bsr; // buffer frames per context second, signed
      const speed = Math.abs(v);
      // A loop the playhead started past (forwards) is never entered: it plays to the end of the buffer.
      const looping = s.loop && !(r >= 0 && p.startFrame >= le && !p.entered);
      let cross = Infinity;
      if (speed > 0) {
        if (durFrames >= 0) {
          cross = Math.min(cross, Math.max(0, durFrames - p.played) / speed);
        }
        if (!looping) {
          cross = Math.min(
            cross,
            v > 0 ? Math.max(0, len - p.pos) / v : Math.max(0, p.pos) / speed,
          );
        }
      }
      const seg = segEnd - t;
      if (cross <= seg) {
        p.t = t + cross;
        return { end: t + cross, progress: p, recheck: null };
      }
      if (!Number.isFinite(seg)) {
        return { end: null, progress: p, recheck: null };
      }
      p.pos += v * seg;
      p.played += speed * seg;
      if (looping) {
        if (!p.entered && (p.startFrame < le ? p.pos >= ls : p.pos < le)) {
          p.entered = true;
        }
        if (p.entered && le > ls) {
          const span = le - ls;
          if (v >= 0 && p.pos >= le) {
            p.pos = ls + ((p.pos - ls) % span);
          } else if (v < 0 && p.pos < ls) {
            p.pos = le - ((ls - p.pos) % span);
          }
        }
      }
      t = segEnd;
    }
    p.t = Math.max(t, p.t);
    return { end: null, progress: p, recheck: null };
  }
}
