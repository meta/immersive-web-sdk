/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * What every realm on a thread shares: the addon, the prelude sources, the HTTP client, source maps and the log
 * redaction list. The page thread and every worker thread build one each.
 */
import { createRequire } from 'node:module';
import { HttpClient } from './http.js';
import { type NativeAddon, type PreludeSource, readPrelude } from './realm.js';
import { SourceMapRegistry } from './source-maps.js';

export interface EnvironmentOptions {
  origin: string;
  addonPath: string;
  bootstrapPath: string;
  preludePaths: string[];
  sensitiveValues: string[];
  /** Agent time: the session's shared cache of dev-server responses. */
  httpCacheDir?: string;
  /** Immutable responses, kept across sessions (http-cache.ts). */
  httpSharedCacheDir?: string;
}

export class RuntimeEnvironment {
  readonly origin: string;
  readonly addon: NativeAddon;
  readonly addonPath: string;
  readonly bootstrap: PreludeSource;
  readonly preludes: PreludeSource[];
  readonly http: HttpClient;
  readonly sourceMaps: SourceMapRegistry;
  private readonly sensitiveValues: string[];

  constructor(options: EnvironmentOptions) {
    this.origin = options.origin;
    this.addonPath = options.addonPath;
    this.addon = createRequire(import.meta.url)(
      options.addonPath,
    ) as NativeAddon;
    this.bootstrap = readPrelude(options.bootstrapPath);
    this.preludes = options.preludePaths.map(readPrelude);
    this.http = new HttpClient(options.origin, {
      ...(options.httpCacheDir ? { cacheDir: options.httpCacheDir } : {}),
      ...(options.httpSharedCacheDir
        ? { sharedCacheDir: options.httpSharedCacheDir }
        : {}),
    });
    this.sourceMaps = new SourceMapRegistry(async (url) => {
      const { head, bytes } = await this.http.fetchBytes(url);
      return head.status === 200 ? bytes.toString('utf8') : null;
    });
    this.sensitiveValues = options.sensitiveValues.filter((v) => v.length > 0);
    installPageStackFormatter();
  }

  /** Removes credentials (the managed-access token, automation endpoints) from text leaving the runtime. */
  redact(text: string): string {
    let out = text;
    for (const value of this.sensitiveValues) {
      out = out.split(value).join('[redacted]');
    }
    return out;
  }

  /** A source-mapped, redacted stack for an error value from any realm. */
  async describeError(
    error: unknown,
  ): Promise<{ name: string; message: string; stack: string }> {
    const e = error as {
      name?: unknown;
      message?: unknown;
      stack?: unknown;
    } | null;
    const isErrorLike = e !== null && typeof e === 'object' && 'message' in e;
    const name =
      isErrorLike && typeof e.name === 'string'
        ? e.name
        : isErrorLike
          ? 'Error'
          : 'Uncaught';
    const message = isErrorLike ? String(e.message) : safeString(error);
    let stack =
      isErrorLike && typeof e.stack === 'string'
        ? pageFrames(e.stack)
        : `${name}: ${message}`;
    await this.sourceMaps.prepare(stack);
    stack = this.sourceMaps.mapStack(stack);
    return { name, message: this.redact(message), stack: this.redact(stack) };
  }
}

/**
 * The page's own frames of a V8 stack: frames in the runtime's host code (file:, node: internals) and in the
 * runtime's preludes (iwn-runtime:) are dropped, as a browser never shows its internals in a page's stacks.
 */
export function pageFrames(stack: string): string {
  return stack
    .split('\n')
    .filter(
      (line) =>
        !/^\s+at\s/.test(line) ||
        !/(\(|\bat\s)(file:|node:|iwn-runtime:)/.test(line),
    )
    .join('\n');
}

/** A frame of the runtime's host code or its preludes, which a browser never shows in a page's stacks. */
const HOST_FRAME_FILE = /^(file:|node:|iwn-runtime:)/;

/**
 * Formats the stacks of errors made in page and worker realms with page frames only, as Chromium does (a page's
 * `error.stack` never shows the browser's internals): host frames (`Realm.call`, `SourceTextModule.evaluate`,
 * prelude code) are left out.
 *
 * Node consults the realm's own `Error.prepareStackTrace` first, so a page that sets one still gets it, and the
 * page sees `Error.prepareStackTrace` undefined, as in Chromium. Without one, Node falls back to the host
 * context's `Error.prepareStackTrace`, installed here. Errors made by the host itself (instances of the host's
 * `Error`) keep every frame.
 */
export function installPageStackFormatter(): void {
  if (Error.prepareStackTrace === formatStack) {
    return;
  }
  Error.prepareStackTrace = formatStack;
}

function formatStack(error: unknown, frames: NodeJS.CallSite[]): string {
  const hostError = error instanceof Error;
  const shown = hostError
    ? frames
    : frames.filter((frame) => {
        const file = frame.getFileName() ?? frame.getScriptNameOrSourceURL();
        return !file || !HOST_FRAME_FILE.test(file);
      });
  let header: string;
  try {
    const e = error as { name?: unknown; code?: unknown; message?: unknown };
    header =
      hostError && typeof e.code === 'string' && e.code.startsWith('ERR_')
        ? `${String(e.name)} [${e.code}]: ${String(e.message)}`
        : Error.prototype.toString.call(error);
  } catch {
    header = 'Error';
  }
  return shown.length === 0
    ? header
    : `${header}\n    at ${shown.map(String).join('\n    at ')}`;
}

/** True for a script URL that is page code (served over http(s), or a blob:/data: script the page made). */
export function isPageScriptUrl(url: string): boolean {
  return /^(https?|blob|data):/.test(url);
}

/** URLs as logs show them: data: URLs shortened (worker scripts can be whole bundles). */
export function displayUrl(url: string): string {
  return url.startsWith('data:') && url.length > 64
    ? `${url.slice(0, 48)}…(${url.length} chars)`
    : url;
}

export function safeString(value: unknown): string {
  try {
    return String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/** Console levels the core bootstrap passes to `__iwn.core.log` (CON-1). */
export function levelName(level: number): 'debug' | 'log' | 'warn' | 'error' {
  return level <= 0
    ? 'debug'
    : level === 1
      ? 'log'
      : level === 2
        ? 'warn'
        : 'error';
}
