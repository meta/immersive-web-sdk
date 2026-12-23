/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The V8 inspector, in process: console calls with their arguments and call sites (`Runtime.consoleAPICalled`, the
 * same CDP event Playwright's console capture uses). There is no inspector endpoint: page code runs only through the
 * session's operations (a debugger could evaluate or pause outside them).
 */
import { Session } from 'node:inspector/promises';

interface RemoteObject {
  type: string;
  subtype?: string;
  value?: unknown;
  unserializableValue?: string;
  description?: string;
  preview?: ObjectPreview;
}

interface ObjectPreview {
  type: string;
  subtype?: string;
  description?: string;
  overflow: boolean;
  properties: Array<{
    name: string;
    type: string;
    value?: string;
    subtype?: string;
  }>;
}

export interface ConsoleCall {
  contextName: string;
  type: string;
  args: string[];
  frames: Array<{
    url: string;
    line: number;
    column: number;
    functionName: string;
  }>;
}

/** Console entries V8 keeps for replay hold their arguments alive; they are discarded this often. */
const DISCARD_EVERY = 200;

export class InspectorBridge {
  private readonly session = new Session();
  private readonly contexts = new Map<number, string>();
  private consoleCount = 0;

  constructor(private readonly onConsole: (call: ConsoleCall) => void) {}

  async start(): Promise<void> {
    this.session.connect();
    this.session.on('Runtime.executionContextCreated', (message) => {
      const ctx = message.params.context;
      this.contexts.set(ctx.id, ctx.name);
    });
    this.session.on('Runtime.executionContextDestroyed', (message) => {
      this.contexts.delete(message.params.executionContextId);
    });
    this.session.on('Runtime.consoleAPICalled', (message) => {
      const params = message.params;
      const contextName = this.contexts.get(params.executionContextId) ?? '';
      this.onConsole({
        contextName,
        type: params.type,
        args: (params.args as RemoteObject[]).map(remoteObjectToString),
        frames: (params.stackTrace?.callFrames ?? []).map((frame) => ({
          url: frame.url,
          line: frame.lineNumber + 1,
          column: frame.columnNumber + 1,
          functionName: frame.functionName,
        })),
      });
      if (++this.consoleCount % DISCARD_EVERY === 0) {
        void this.session.post('Runtime.discardConsoleEntries').catch(() => {});
      }
    });
    await this.session.post('Runtime.enable');
  }

  /** Told about a runtime-level warning (reported to the parent as a `runtime` console entry). */
  onRuntimeWarning: ((text: string) => void) | null = null;

  close(): void {
    this.session.disconnect();
  }
}

/**
 * One console argument as text, as the Chromium capture stores it (JSON of the value, strings quoted), with the
 * inspector's preview standing in for objects.
 */
export function remoteObjectToString(o: RemoteObject): string {
  if (o.type === 'undefined') {
    return 'undefined';
  }
  if (o.unserializableValue !== undefined) {
    return o.unserializableValue;
  }
  if ('value' in o && o.value !== undefined) {
    try {
      return JSON.stringify(o.value) ?? String(o.value);
    } catch {
      return String(o.value);
    }
  }
  if (o.preview) {
    return previewToString(o.preview);
  }
  return o.description ?? o.type;
}

function previewToString(preview: ObjectPreview): string {
  const value = (p: { type: string; value?: string; subtype?: string }) =>
    p.type === 'string'
      ? JSON.stringify(p.value ?? '')
      : (p.value ?? p.subtype ?? p.type);
  if (preview.subtype === 'array' || preview.subtype === 'typedarray') {
    const items = preview.properties
      .filter((p) => /^\d+$/.test(p.name))
      .map(value);
    return `[${items.join(',')}${preview.overflow ? ',…' : ''}]`;
  }
  if (preview.subtype === 'error' || preview.type === 'function') {
    return preview.description ?? preview.type;
  }
  const entries = preview.properties.map(
    (p) => `${JSON.stringify(p.name)}:${value(p)}`,
  );
  return `{${entries.join(',')}${preview.overflow ? ',…' : ''}}`;
}
