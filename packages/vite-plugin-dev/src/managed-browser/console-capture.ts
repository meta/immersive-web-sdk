/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { errorMessage } from './internals.js';

/**
 * Log types for the server-side console capture.
 */
export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug' | 'trace';

export type BrowserEventKind =
  | 'console'
  | 'dialog'
  | 'download'
  | 'navigation'
  | 'pageerror'
  | 'popup'
  | 'requestfailed'
  /** The managed runtime itself (e.g. its process crashed and was relaunched), not the page. */
  | 'runtime';

export interface CapturedLog {
  timestamp: number;
  level: LogLevel;
  message: string;
  args: string[];
  kind: BrowserEventKind;
  url?: string;
  frameUrl?: string;
  lineNumber?: number;
  columnNumber?: number;
  method?: string;
  resourceType?: string;
  failure?: string;
  repeatCount?: number;
  /** Source-mapped call stack (the Node runtime reports one for warnings, errors and traces). */
  stack?: string;
  /** The realm that logged, when not the page itself (`worker 2 'physics'`). */
  source?: string;
}

export interface LogQuery {
  count?: number;
  level?: LogLevel | LogLevel[];
  pattern?: string;
  since?: number;
  until?: number;
}

const MAX_LOGS = 1000;

const DEFAULT_LOG_QUERY_COUNT = 100;

const MAX_LOG_QUERY_COUNT = 200;

const MAX_LOG_RESPONSE_BYTES = 256 * 1024;

const MAX_LOG_ARGUMENT_LENGTH = 4_000;

export const MAX_LOG_MESSAGE_LENGTH = 16_000;

export const MAX_CONSOLE_SERIALIZATION_JOBS = 100;

const TRACE_PREFIX = '[IWSDK-MCP-TRACE]';

export function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 14))}…[truncated]`;
}

/** Map Playwright console message types to our LogLevel. */
export const PLAYWRIGHT_TYPE_MAP: Record<string, LogLevel | undefined> = {
  log: 'log',
  info: 'info',
  warning: 'warn',
  error: 'error',
  debug: 'debug',
  trace: 'trace',
  assert: 'error',
};

/**
 * Server-side console capture that accumulates Playwright console events.
 */
class ServerSideConsoleCapture {
  private logs: CapturedLog[] = [];

  add(
    level: LogLevel,
    message: string,
    details: Partial<Omit<CapturedLog, 'timestamp' | 'level' | 'message'>> = {},
    timestamp = Date.now(),
  ): CapturedLog {
    message = truncateText(message, MAX_LOG_MESSAGE_LENGTH);
    const args = (details.args ?? [message])
      .slice(0, 10)
      .map((argument) => truncateText(argument, MAX_LOG_ARGUMENT_LENGTH));
    // Log compaction: if the last entry has the same level + message,
    // increment repeatCount instead of adding a new entry.
    const last = this.logs[this.logs.length - 1];
    const kind = details.kind ?? 'console';
    if (
      last &&
      last.level === level &&
      last.message === message &&
      last.kind === kind &&
      last.url === details.url &&
      last.frameUrl === details.frameUrl
    ) {
      last.repeatCount = (last.repeatCount ?? 1) + 1;
      last.timestamp = timestamp;
      return last;
    }

    const entry: CapturedLog = {
      timestamp,
      level,
      message,
      args,
      ...details,
      kind,
    };
    this.logs.push(entry);

    if (this.logs.length > MAX_LOGS) {
      this.logs.shift();
    }
    return entry;
  }

  updateArgs(entry: CapturedLog, args: string[]): void {
    if (!this.logs.includes(entry)) {
      return;
    }
    entry.args = args
      .slice(0, 10)
      .map((argument) => truncateText(argument, MAX_LOG_ARGUMENT_LENGTH));
  }

  query(options: LogQuery = {}): CapturedLog[] {
    let result = [...this.logs];

    if (options.level) {
      const levels = Array.isArray(options.level)
        ? options.level
        : [options.level];
      if (levels.length > 0) {
        result = result.filter((log) => levels.includes(log.level));
      }
    }

    if (options.since) {
      result = result.filter((log) => log.timestamp >= options.since!);
    }
    if (options.until) {
      result = result.filter((log) => log.timestamp <= options.until!);
    }

    if (options.pattern) {
      const regex = new RegExp(options.pattern, 'i');
      result = result.filter((log) => regex.test(log.message));
    }

    const count = Math.min(
      MAX_LOG_QUERY_COUNT,
      Math.max(1, options.count ?? DEFAULT_LOG_QUERY_COUNT),
    );
    result = result.slice(-count);

    const bounded: CapturedLog[] = [];
    let responseBytes = 2;
    for (let index = result.length - 1; index >= 0; index -= 1) {
      const entry = result[index]!;
      const entryBytes = Buffer.byteLength(JSON.stringify(entry), 'utf8') + 1;
      if (responseBytes + entryBytes > MAX_LOG_RESPONSE_BYTES) {
        break;
      }
      bounded.unshift(entry);
      responseBytes += entryBytes;
    }

    return bounded;
  }
}

function createBoundedAsyncEnqueue(maxPending: number) {
  let pending = 0;
  let tail = Promise.resolve();
  return (operation: () => Promise<void>): boolean => {
    if (pending >= maxPending) {
      return false;
    }
    pending += 1;
    tail = tail
      .then(operation)
      .catch(() => {}) // Best-effort enrichment; keep synchronous fallback.
      .finally(() => {
        pending -= 1;
      });
    return true;
  };
}

export interface BrowserEventProfiler {
  note(interruption: { at: number; kind: string; value?: string }): void;
}

/** One console call as a runtime reports it (Playwright's ConsoleMessage, the Node runtime's console event). */
export interface RuntimeConsoleMessage {
  level: LogLevel;
  /** The runtime's own name for the call (Playwright's `warning`), printed in the terminal instead of the level. */
  type?: string;
  text: string;
  /** Per-argument text; may be refined later with {@link ManagedBrowserConsole.updateArgs}. */
  args: string[];
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
  stack?: string;
  /** Set for worker realms (`worker 2 'physics'`). */
  source?: string;
  timestamp?: number;
}

/** Replaces every occurrence of each (non-empty) sensitive value with `[redacted]`. */
export function redactSensitiveValues(
  value: string,
  sensitiveValues: ReadonlyArray<string | null | undefined>,
): string {
  let result = value;
  for (const sensitive of sensitiveValues) {
    if (sensitive) {
      result = result.split(sensitive).join('[redacted]');
    }
  }
  return result;
}

/**
 * Owns the managed runtime's event log: redaction, storage, compaction and queries. Runtimes feed it through the
 * `record*` methods (chromium-console.ts attaches Playwright's page events; the Node runtime forwards its IPC
 * events), so both report the same entries.
 */
export class ManagedBrowserConsole {
  private readonly capture = new ServerSideConsoleCapture();
  private readonly enqueueSerialization = createBoundedAsyncEnqueue(
    MAX_CONSOLE_SERIALIZATION_JOBS,
  );
  private readonly sensitiveValues: string[];

  constructor(
    private readonly verbose: boolean,
    sensitiveValues: Array<string | null | undefined>,
    private readonly profiler: BrowserEventProfiler | null = null,
  ) {
    this.sensitiveValues = sensitiveValues.filter((value): value is string =>
      Boolean(value),
    );
  }

  sanitize(value: string): string {
    return redactSensitiveValues(value, this.sensitiveValues);
  }

  /** Records a console call; returns the entry so asynchronous argument serialization can refine it. */
  recordConsole(message: RuntimeConsoleMessage): CapturedLog {
    const timestamp = message.timestamp ?? Date.now();
    const sanitizedText = this.sanitize(message.text);
    if (/\[vite\].*(hot updated|full reload)/i.test(message.text)) {
      this.profiler?.note({ at: timestamp, kind: 'hmr', value: sanitizedText });
    }
    const args = message.args.map((argument) => this.sanitize(argument));
    const entry = this.capture.add(
      message.level,
      sanitizedText,
      {
        args: args.length > 0 ? args : [sanitizedText],
        columnNumber: message.columnNumber,
        frameUrl: message.url ? this.sanitize(message.url) : undefined,
        kind: 'console',
        lineNumber: message.lineNumber,
        url: message.url ? this.sanitize(message.url) : undefined,
        ...(message.stack ? { stack: this.sanitize(message.stack) } : {}),
        ...(message.source ? { source: message.source } : {}),
      },
      timestamp,
    );
    this.echoConsole(
      message.type ?? message.level,
      message.text,
      message.source,
    );
    return entry;
  }

  /** Prints a console call in the dev server's terminal: errors always, the rest when verbose or traced. */
  echoConsole(type: string, text: string, source?: string): void {
    const realm = source ? `:${source}` : '';
    if (type === 'error') {
      console.error(`[browser${realm}]`, this.sanitize(text));
    } else if (this.verbose || text.startsWith(TRACE_PREFIX)) {
      console.log(`[browser${realm}:${type}]`, this.sanitize(text));
    }
  }

  /** Refines an entry's arguments off the event path (bounded queue; best effort). */
  updateArgs(entry: CapturedLog, serialize: () => Promise<string[]>): void {
    this.enqueueSerialization(async () => {
      const args = (await serialize()).map((argument) =>
        this.sanitize(argument),
      );
      this.capture.updateArgs(entry, args.length > 0 ? args : [entry.message]);
    });
  }

  /** An uncaught exception or unhandled rejection (Playwright's `pageerror`). */
  recordPageError(
    text: string,
    url: string | undefined,
    source?: string,
  ): void {
    const sanitizedText = this.sanitize(text);
    this.capture.add('error', `[uncaught] ${sanitizedText}`, {
      kind: 'pageerror',
      url: url == null ? undefined : this.sanitize(url),
      ...(source ? { source } : {}),
    });
    console.error(
      source ? `[browser:pageerror:${source}]` : '[browser:pageerror]',
      sanitizedText,
    );
  }

  recordRequestFailed(request: {
    failure: string;
    frameUrl?: string;
    method: string;
    resourceType: string;
    url: string;
    source?: string;
  }): void {
    this.capture.add(
      'error',
      this.sanitize(`${request.method} ${request.url}: ${request.failure}`),
      {
        failure: this.sanitize(request.failure),
        frameUrl:
          request.frameUrl == null
            ? undefined
            : this.sanitize(request.frameUrl),
        kind: 'requestfailed',
        method: request.method,
        resourceType: request.resourceType,
        url: this.sanitize(request.url),
        ...(request.source ? { source: request.source } : {}),
      },
    );
  }

  recordDialog(type: string, message: string, url: string): void {
    this.capture.add('warn', this.sanitize(`${type}: ${message}`), {
      kind: 'dialog',
      url: this.sanitize(url),
    });
  }

  recordDownload(filename: string, url: string): void {
    this.capture.add('info', `Download started: ${filename}`, {
      kind: 'download',
      url: this.sanitize(url),
    });
  }

  /** An event of the managed runtime itself (not the page), e.g. a crash of its process. */
  recordRuntimeEvent(level: LogLevel, text: string, url?: string): void {
    const sanitizedText = this.sanitize(text);
    this.capture.add(level, sanitizedText, {
      kind: 'runtime',
      ...(url == null ? {} : { url: this.sanitize(url) }),
    });
    console.error('[browser:runtime]', sanitizedText);
  }

  recordPopup(url: string): void {
    this.capture.add('info', this.sanitize(`Popup opened: ${url}`), {
      kind: 'popup',
      url: this.sanitize(url),
    });
  }

  recordNavigation(url: string, message = `Frame navigated: ${url}`): void {
    this.profiler?.note({ at: Date.now(), kind: 'navigation', value: url });
    this.capture.add('info', this.sanitize(message), {
      frameUrl: this.sanitize(url),
      kind: 'navigation',
      url: this.sanitize(url),
    });
  }

  query(options?: LogQuery): CapturedLog[] {
    return this.capture.query(options);
  }

  warnRestoreFailure(operation: string, error: unknown): void {
    this.addInternalWarning(
      `${operation} succeeded, but the previous workspace view could not be restored: ${errorMessage(
        error,
      )}`,
    );
  }

  private addInternalWarning(message: string): void {
    const sanitized = truncateText(
      this.sanitize(message),
      MAX_LOG_MESSAGE_LENGTH,
    );
    this.capture.add('warn', sanitized, {
      args: [sanitized],
      kind: 'console',
    });
    console.warn('[browser]', sanitized);
  }
}
