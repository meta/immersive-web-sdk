/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Source maps for the scripts the runtime loads, so stacks and log locations name the app's sources (`src/x.ts`)
 * rather than Vite's transformed output. Vite inlines a map into every transformed module
 * (`//# sourceMappingURL=data:...`); external maps are fetched on first use. V8 parses the same comment itself, so
 * DevTools attached to the inspector maps sources on its own.
 */
import { SourceMap } from 'node:module';

const SOURCE_MAP_COMMENT = /\/\/[#@]\s*sourceMappingURL=([^\s'"]+)\s*$/;

export type FetchText = (url: string) => Promise<string | null>;

interface Entry {
  /**
   * The map's JSON, kept as bytes outside the JS heap and parsed on first use: a parsed map holds one small array
   * per mapping segment, so parsing every module's map up front cost hundreds of MB of heap on a mid-size app.
   */
  json: Buffer | null;
  /** An external map not fetched yet. */
  pendingUrl: string | null;
}

/** How many parsed maps are kept (most recently used); the rest are parsed again from their bytes when needed. */
const PARSED_MAPS = 24;

export interface MappedPosition {
  url: string;
  /** 1-based */
  line: number;
  /** 1-based */
  column: number;
  name?: string;
}

export class SourceMapRegistry {
  private readonly entries = new Map<string, Entry>();
  private readonly parsed = new Map<string, SourceMap | null>();

  constructor(private readonly fetchText: FetchText) {}

  /** Records the map a script source points at (call for every script and module the runtime evaluates). */
  register(scriptUrl: string, source: string): void {
    const tail = source.slice(Math.max(0, source.length - 4096 * 64));
    const lastLines = tail.trimEnd().split('\n').slice(-3);
    let ref: string | null = null;
    for (const line of lastLines) {
      const m = SOURCE_MAP_COMMENT.exec(line.trim());
      if (m) {
        ref = m[1]!;
      }
    }
    this.parsed.delete(scriptUrl);
    if (!ref) {
      this.entries.delete(scriptUrl);
      return;
    }
    if (ref.startsWith('data:')) {
      this.entries.set(scriptUrl, {
        json: decodeDataUrl(ref),
        pendingUrl: null,
      });
      return;
    }
    let resolved: string;
    try {
      resolved = new URL(ref, scriptUrl).href;
    } catch {
      return;
    }
    this.entries.set(scriptUrl, { json: null, pendingUrl: resolved });
  }

  /** Fetches the external maps that `stack` refers to, so a following {@link mapStack} can use them. */
  async prepare(stack: string): Promise<void> {
    const urls = new Set<string>();
    for (const frame of parseFrames(stack)) {
      urls.add(frame.url);
    }
    await Promise.all(
      [...urls].map(async (url) => {
        const entry = this.entries.get(url);
        if (!entry?.pendingUrl) {
          return;
        }
        const pending = entry.pendingUrl;
        entry.pendingUrl = null;
        const text = await this.fetchText(pending).catch(() => null);
        entry.json = text ? Buffer.from(text, 'utf8') : null;
        this.parsed.delete(url);
      }),
    );
  }

  /** Maps one generated position (1-based line and column); null when the script has no map or no mapping there. */
  map(url: string, line: number, column: number): MappedPosition | null {
    const map = this.parsedMap(url);
    if (!map) {
      return null;
    }
    const found = map.findEntry(line - 1, column - 1) as {
      originalSource?: string;
      originalLine?: number;
      originalColumn?: number;
      name?: string;
    };
    if (
      !found ||
      found.originalSource === undefined ||
      found.originalLine === undefined
    ) {
      return null;
    }
    let original = found.originalSource;
    try {
      original = new URL(found.originalSource, url).href;
    } catch {
      // keep the map's own spelling
    }
    return {
      url: original,
      line: found.originalLine + 1,
      column: (found.originalColumn ?? 0) + 1,
      ...(found.name ? { name: found.name } : {}),
    };
  }

  private parsedMap(url: string): SourceMap | null {
    if (this.parsed.has(url)) {
      const map = this.parsed.get(url)!;
      this.parsed.delete(url); // most recently used last
      this.parsed.set(url, map);
      return map;
    }
    const json = this.entries.get(url)?.json;
    if (!json) {
      return null;
    }
    let map: SourceMap | null = null;
    try {
      map = new SourceMap(JSON.parse(json.toString('utf8')));
    } catch {
      map = null;
    }
    this.parsed.set(url, map);
    if (this.parsed.size > PARSED_MAPS) {
      this.parsed.delete(this.parsed.keys().next().value!);
    }
    return map;
  }

  /** Rewrites every `url:line:col` frame of a V8 stack to its original position where a map knows it. */
  mapStack(stack: string): string {
    return stack
      .split('\n')
      .map((line) => {
        const frame = parseFrame(line);
        if (!frame) {
          return line;
        }
        const mapped = this.map(frame.url, frame.line, frame.column);
        if (!mapped) {
          return line;
        }
        return line.replace(
          `${frame.url}:${frame.line}:${frame.column}`,
          `${mapped.url}:${mapped.line}:${mapped.column}`,
        );
      })
      .join('\n');
  }
}

interface StackFrame {
  url: string;
  line: number;
  column: number;
}

const FRAME =
  /(?:\(|\bat\s+|@)((?:https?|blob|data|file|iwn-runtime):[^\s()]*?):(\d+):(\d+)\)?\s*$/;

function parseFrame(line: string): StackFrame | null {
  const m = FRAME.exec(line);
  if (!m) {
    return null;
  }
  return { url: m[1]!, line: Number(m[2]), column: Number(m[3]) };
}

function parseFrames(stack: string): StackFrame[] {
  const out: StackFrame[] = [];
  for (const line of stack.split('\n')) {
    const frame = parseFrame(line);
    if (frame) {
      out.push(frame);
    }
  }
  return out;
}

function decodeDataUrl(ref: string): Buffer | null {
  const comma = ref.indexOf(',');
  if (comma < 0) {
    return null;
  }
  const meta = ref.slice(5, comma);
  const payload = ref.slice(comma + 1);
  try {
    return meta.endsWith(';base64')
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf8');
  } catch {
    return null;
  }
}
