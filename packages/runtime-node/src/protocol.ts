/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The IPC protocol between the dev server (parent, `NodeRuntimeProcess`) and the runtime child process. Messages go
 * over Node's IPC channel with `serialization: 'advanced'` (structured clone), so byte payloads travel as
 * `Uint8Array` without base64.
 *
 * parent -> child   {@link RuntimeRequest}       one request, one {@link RuntimeResponse} with the same id
 * child -> parent   {@link RuntimeAck}           the child started handling a request (sent before it runs)
 * child -> parent   {@link RuntimeResponse}
 * child -> parent   {@link RuntimeEventMessage}  unsolicited: logs, errors, navigation, worker lifecycle
 */

import type {
  AgentClockInit,
  ClockAdvanceRequest,
  ClockChildStatus,
  ClockNavigationEvent,
  ClockSegmentResult,
} from './clock-protocol.js';

/** Bumped on any incompatible change; the parent refuses a child that reports another version. */
export const RUNTIME_PROTOCOL_VERSION = 3;

export type RenderMode = 'continuous' | 'on-demand';

/** What the child needs to start. Sent as the first request (`init`). */
export interface RuntimeInitParams {
  protocolVersion: number;
  /** Absolute app URL on the dev server, e.g. `https://localhost:8081/`. */
  url: string;
  /** The dev server, e.g. `https://localhost:8081`: the only origin the child loads from (documents included). */
  devServer: string;
  viewport: { width: number; height: number };
  /** Scripts evaluated in every page realm before the document's scripts (Playwright `addInitScript` semantics). */
  initScripts: string[];
  /** Where localStorage persists (the managed profile directory). */
  storageDir: string;
  /** Values redacted from every log and error the child reports. */
  sensitiveValues?: string[];
  /** Where the natives and preludes are (resolved by the parent from @iwer/native-node). */
  native: NativeArtifacts;
  /** Agent time (clock-protocol.ts): the Node runtime has no real time. */
  clock: AgentClockInit;
}

/** The files the child loads: the addon and the @iwer/native preludes (the APK's single source of truth). */
export interface NativeArtifacts {
  addonPath: string;
  addonVersion: string;
  bootstrapPath: string;
  pagePreludes: string[];
  workerPreludes: string[];
  canvas2dFontDir: string;
  /** The ANGLE bundle (the installed @iwer/angle-<platform>); older @iwer/native-node builds don't report it. */
  angleDir?: string;
}

export interface RuntimeInitResult {
  protocolVersion: number;
  pid: number;
  nodeVersion: string;
  v8Version: string;
  addon: { path: string; version: string; nodeAbi: number };
  gl: { renderer: string; version: string; vendor: string };
  /** The boot segment (the startup report's raw material). */
  clock: ClockSegmentResult;
}

/** The page realm the runtime currently hosts. */
export interface PageIdentity {
  /** Incremented on every navigation (load, reload). */
  generation: number;
  url: string;
  title: string;
  /** `loading` until the entry modules evaluated, then `complete`; `crashed` after a fatal error. */
  state: 'loading' | 'complete' | 'crashed';
}

export interface EvaluateParams {
  /**
   * A function source, called with `arg`, evaluated in the page realm (Playwright `page.evaluate(fn, arg)`
   * semantics: the result is awaited when it is a promise and must be structured-cloneable).
   */
  functionSource: string;
  arg?: unknown;
  timeoutMs?: number;
  /**
   * Agent time: a synchronous read with no side effects (the dev server's own probes). It runs even while a
   * command's settle finishes in the background, without a settle of its own.
   */
  readOnly?: boolean;
}

export interface CaptureParams {
  /** Unused (the capture is the kept frame); accepted from older parents. */
  requestFrames?: number;
  timeoutMs?: number;
}

/** RGBA pixels of the kept frame (the last image an advance drew), top row first. */
export interface CaptureResult {
  width: number;
  height: number;
  rgba: Uint8Array;
  /** The frame number (since page load) the pixels belong to. */
  frame: number;
  page: PageIdentity;
}

/** Trusted input dispatched into the page realm's DOM (canvas coordinates are viewport CSS pixels). */
export type InputEvent =
  | {
      kind: 'pointer';
      type: 'move' | 'down' | 'up';
      x: number;
      y: number;
      button?: 'left' | 'middle' | 'right';
    }
  | { kind: 'wheel'; x: number; y: number; deltaX: number; deltaY: number }
  | { kind: 'key'; type: 'down' | 'up'; key: string; code?: string }
  | {
      kind: 'click';
      x: number;
      y: number;
      button?: 'left' | 'middle' | 'right';
    }
  | { kind: 'selector'; action: 'click' | 'focus' | 'hover'; selector: string };

export interface InputResult {
  dispatched: number;
  /** One entry per event: the element the event targeted (`canvas#id.class`). */
  targets: Array<string | null>;
}

/** Requests the parent can send; `init` must be first. */
export interface RuntimeMethods {
  init: { params: RuntimeInitParams; result: RuntimeInitResult };
  evaluate: { params: EvaluateParams; result: unknown };
  /** The kept frame (the last image an advance drew). */
  capture: { params: CaptureParams; result: CaptureResult };
  input: { params: { events: InputEvent[] }; result: InputResult };
  /** Agent time: hands back sessionStorage before exiting (the next page of the run gets it). */
  shutdown: {
    params: undefined;
    result: { sessionStore: Array<[string, string]> } | null;
  };
  /**
   * A runtime command (`ecs_*`, `xr`, `scene_*` …) for the page's dispatcher (`__IWSDK_PAGE_DISPATCH`, the one the
   * browser bridge uses), run as a task at the boundary. Answers the JSON-RPC payload the bridge would have sent:
   * `{result}` or `{error: {code, message, data?}}`; a command that needs app time answers `{result: {queued|pending,
   * input}}` and its real result is in the next report's inputs.
   */
  pageCommand: {
    params: { method: string; params: Record<string, unknown> };
    result: PageCommandReply;
  };
  /**
   * Agent time only, at a session sync: evaluates edited system files again on the running page (`dev.hotSystems`).
   * `reload`: they need a fresh page after all. `error`: the new code failed and the old systems still run.
   */
  hotUpdate: { params: HotUpdateRequest; result: HotUpdateResult };
  /** Agent time only. */
  clockAdvance: { params: ClockAdvanceRequest; result: ClockSegmentResult };
  clockStatus: { params: undefined; result: ClockChildStatus };
  /** Cancels the running advance at the next frame boundary (also reachable over the control pipe). */
  clockCancel: {
    params: { seq?: number } | undefined;
    result: { cancelled: boolean };
  };
}

/** What vite-plugin-dev found to evaluate again: root-relative files, their module URLs, and every changed module. */
export interface HotUpdateRequest {
  files: string[];
  urls: string[];
  stale: string[];
}

export type HotUpdateResult =
  | { kind: 'updated'; systems: string[] }
  | { kind: 'reload'; reason: string }
  | { kind: 'error'; message: string };

/** The reply of a page command, as the bridge sent it over its WebSocket. */
export type PageCommandReply =
  | { result: unknown }
  | {
      error: {
        code: number;
        message: string;
        cause?: string;
        data?: Record<string, unknown>;
      };
    };

export type RuntimeMethod = keyof RuntimeMethods;

export interface RuntimeRequest<M extends RuntimeMethod = RuntimeMethod> {
  kind: 'request';
  id: number;
  method: M;
  params: RuntimeMethods[M]['params'];
}

export interface RuntimeErrorPayload {
  message: string;
  /** Stable machine code, e.g. `evaluation_failed`, `timeout`, `not_supported_in_node_runtime`. */
  code: string;
  stack?: string;
}

/**
 * The child read a request and starts handling it: sent before the handler runs (the child is single-threaded, so a
 * request without one when the channel closes never ran). A killed child's channel stays open for tens of ms, so a
 * request written then is "sent" but never read; only the ack says it reached the child.
 */
export interface RuntimeAck {
  kind: 'ack';
  id: number;
}

export type RuntimeResponse =
  | { kind: 'response'; id: number; ok: true; result: unknown }
  | { kind: 'response'; id: number; ok: false; error: RuntimeErrorPayload };

export type ConsoleLevel =
  | 'log'
  | 'info'
  | 'warn'
  | 'error'
  | 'debug'
  | 'trace';

/** Where a log or error came from: the page realm, a worker realm (`worker 2 'physics'`), or `runtime` (the host itself). */
export type RealmLabel = string;

export interface ConsoleEvent {
  level: ConsoleLevel;
  /** The console formatter's text (the same formatter as the APK runtime). */
  text: string;
  /** One string per argument: JSON when serializable, else the formatter's text for it. */
  args: string[];
  url?: string;
  /** 1-based, source-mapped when the script has a source map. */
  lineNumber?: number;
  columnNumber?: number;
  /** Source-mapped call stack (one frame per line, `at fn (url:line:col)`). */
  stack?: string;
  realm: RealmLabel;
  timestamp: number;
}

export interface PageErrorEvent {
  name: string;
  message: string;
  /** Source-mapped stack. */
  stack: string;
  kind: 'exception' | 'unhandledrejection';
  realm: RealmLabel;
  timestamp: number;
}

export interface RequestFailedEvent {
  url: string;
  method: string;
  failure: string;
  resourceType: 'fetch' | 'script' | 'websocket' | 'document' | 'worker';
  realm: RealmLabel;
  timestamp: number;
}

export interface NavigationEvent {
  kind: 'load' | 'reload' | 'hmr';
  url: string;
  generation: number;
  detail?: string;
  timestamp: number;
}

export interface DialogEvent {
  type: 'alert' | 'confirm' | 'prompt' | 'beforeunload';
  message: string;
  timestamp: number;
}

export interface PopupEvent {
  url: string;
  timestamp: number;
}

export interface WorkerLifecycleEvent {
  phase: 'started' | 'exited';
  id: number;
  url: string;
  name: string;
  timestamp: number;
}

export interface RuntimeEvents {
  /** Agent time: the page asked to navigate outside an advance; the parent loads the next page. */
  clockNavigation: ClockNavigationEvent;
  /**
   * Agent time: the page's clock facts (what `clock status` reports), pushed before every task's reply and at most
   * every 250 ms of wall time during an advance, so that the parent never has to ask a child that may be hung.
   */
  clockFacts: ClockChildStatus;
  console: ConsoleEvent;
  pageerror: PageErrorEvent;
  requestfailed: RequestFailedEvent;
  navigation: NavigationEvent;
  dialog: DialogEvent;
  popup: PopupEvent;
  worker: WorkerLifecycleEvent;
}

export type RuntimeEventName = keyof RuntimeEvents;

export interface RuntimeEventMessage<
  E extends RuntimeEventName = RuntimeEventName,
> {
  kind: 'event';
  event: E;
  data: RuntimeEvents[E];
}

export type ChildMessage = RuntimeAck | RuntimeResponse | RuntimeEventMessage;
