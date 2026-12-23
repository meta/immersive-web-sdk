/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * What changed on disk since the Node page read it (DESIGN §4.6), for one dev server generation. The baseline is
 * taken when Vite reads a module (its transform hook) or serves a public file, never at serve time from Vite's cache:
 * a cached transform would record the new mtime for stale code. A file keeps its first baseline until `accept`
 * re-baselines it after a reload. Index.html and tsconfig*.json (the reload set) and the files Vite restarts for
 * (the restart set: the config file and what it imports, the mode's env files, iwsdk.config.json, the lockfile) are
 * baselined when the generation starts.
 */
import { createHash } from 'crypto';
import { readdirSync, readFileSync, realpathSync, statSync } from 'fs';
import path from 'path';
import type { LogErrorOptions, Logger } from 'vite';

type Kind = 'module' | 'public' | 'reload' | 'restart' | 'lockfile';
interface Baseline {
  size: number;
  mtimeMs: number;
  ino: number;
  hash: string;
}

export interface TrackerCheck {
  /** Root-relative paths of every changed file. */
  changed: string[];
  restart?: 'config' | 'dependencies';
  /** The restart-set files behind `restart`; otherwise `changed`. */
  because: string[];
  /** This config was tried and its restart failed (DESIGN §4.8): answer `restart_failed`, don't restart again. */
  restartFailed?: { file: string; log: string[] };
}

export interface FileTrackerOptions {
  root: string;
  mode: string;
  configFile?: string;
  configFileDependencies?: string[];
  envDir?: string | false;
  /** Vite's cacheDir: optimized deps (`?v=`) are immutable to the child and left out. */
  cacheDir?: string;
}

const LOCKFILES = [
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
];
const TSCONFIG = /(^|[\\/])tsconfig[^\\/]*\.json$/;

/** On Windows the relative path to another drive is absolute, not `..`. */
export function isInside(
  directory: string,
  file: string,
  paths: Pick<typeof path, 'relative' | 'isAbsolute'> = path,
): boolean {
  const relative = paths.relative(directory, file);
  return !relative.startsWith('..') && !paths.isAbsolute(relative);
}

function statFile(file: string): Omit<Baseline, 'hash'> | null {
  try {
    const s = statSync(file);
    return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs, ino: s.ino } : null;
  } catch {
    return null;
  }
}

function hashFile(file: string): string {
  try {
    return createHash('sha1').update(readFileSync(file)).digest('hex');
  } catch {
    return '-';
  }
}

function baseline(file: string): Baseline | null {
  const s = statFile(file);
  return s && { ...s, hash: hashFile(file) };
}

export class FileTracker {
  /** By absolute path in the system's own form (`path.resolve`). */
  private readonly files = new Map<
    string,
    { kind: Kind; base: Baseline | null }
  >();
  /** When the watcher last reported each file (the tsconfig wait). */
  private readonly watched = new Map<string, number>();
  private failed: { hash: string; file: string; log: string[] } | null = null;

  constructor(private readonly o: FileTrackerOptions) {
    const root = o.root;
    const add = (file: string, kind: Kind) =>
      this.files.set(path.resolve(root, file), {
        kind,
        base: baseline(path.resolve(root, file)),
      });
    add('index.html', 'reload');
    try {
      for (const name of readdirSync(root)) {
        if (TSCONFIG.test(name)) {
          add(name, 'reload');
        }
      }
    } catch {}
    const envDir =
      o.envDir === false ? null : path.resolve(root, o.envDir ?? '');
    for (const file of [
      ...(o.configFile ? [o.configFile] : []),
      ...(o.configFileDependencies ?? []),
      ...(envDir
        ? ['.env', '.env.local', `.env.${o.mode}`, `.env.${o.mode}.local`].map(
            (name) => path.join(envDir, name),
          )
        : []),
      'iwsdk.config.json',
    ]) {
      add(file, 'restart');
    }
    // The nearest lockfile, up from the root (a workspace app's lockfile is its workspace's).
    for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
      const found = LOCKFILES.find((name) => statFile(path.join(dir, name)));
      if (found) {
        add(path.join(dir, found), 'lockfile');
        break;
      }
      if (path.dirname(dir) === dir) {
        break;
      }
    }
  }

  /** Vite read `id` (transform hook): baseline its file, unless it is a dependency or already tracked. */
  read(id: string): void {
    if (id.startsWith('\0') || id.includes('?v=')) {
      return;
    }
    const [name] = id.split('?') as [string];
    // Vite's ids have forward slashes on Windows too.
    const file = path.resolve(name);
    if (!path.isAbsolute(name) || this.files.has(file)) {
      return;
    }
    if (this.o.cacheDir && isInside(this.o.cacheDir, file)) {
      return;
    }
    let real: string;
    try {
      real = realpathSync(file);
    } catch {
      return;
    }
    // Linked workspace packages count (their realpath is outside node_modules); installed packages don't.
    if (real.split(/[\\/]/).includes('node_modules')) {
      return;
    }
    const base = baseline(file);
    if (base) {
      this.files.set(file, { kind: 'module', base });
    }
  }

  /** A public file was served (the public middleware): baseline it. */
  served(name: string): void {
    const file = path.resolve(name);
    if (!this.files.has(file)) {
      const base = baseline(file);
      if (base) {
        this.files.set(file, { kind: 'public', base });
      }
    }
  }

  /** Vite's watcher reported `file` (for the tsconfig wait). */
  noteWatcher(file: string): void {
    this.watched.set(path.resolve(file), Date.now());
  }

  check(): TrackerCheck {
    const changed: string[] = [];
    const restartFiles: string[] = [];
    let dependencies = false;
    for (const [file, entry] of this.files) {
      const now = statFile(file);
      const base = entry.base;
      if (
        base == null
          ? now == null
          : now != null &&
            now.size === base.size &&
            now.mtimeMs === base.mtimeMs &&
            now.ino === base.ino
      ) {
        continue;
      }
      // Formatters and atomic saves change mtime/ino, not content.
      if (
        base &&
        now &&
        now.size === base.size &&
        hashFile(file) === base.hash
      ) {
        entry.base = { ...now, hash: base.hash };
        continue;
      }
      const rel = this.relative(file);
      changed.push(rel);
      if (entry.kind === 'restart' || entry.kind === 'lockfile') {
        restartFiles.push(rel);
        dependencies ||= entry.kind === 'lockfile';
      }
    }
    if (dependencies) {
      return { changed, restart: 'dependencies', because: restartFiles };
    }
    if (restartFiles.length > 0) {
      const failed =
        this.failed && this.failed.hash === this.configHash()
          ? { file: this.failed.file, log: this.failed.log }
          : undefined;
      return {
        changed,
        restart: 'config',
        because: restartFiles,
        ...(failed ? { restartFailed: failed } : {}),
      };
    }
    return { changed, because: changed };
  }

  /** The changed files right now (`clock status.codeChanged`). */
  pending(): string[] {
    return this.check().changed;
  }

  /**
   * Notes these files' content before an update in place. Calling the result makes that content the new baseline: a
   * save during the update stays a pending change.
   */
  prepare(files: string[]): () => void {
    const bases = files.map((rel) => {
      const file = path.resolve(this.o.root, rel);
      return [this.files.get(file), baseline(file)] as const;
    });
    return () => {
      for (const [entry, base] of bases) {
        if (entry && base) {
          entry.base = base;
        }
      }
    };
  }

  /** The page reloaded with these files (root-relative): their current state is the new baseline. */
  accept(files: string[]): void {
    for (const rel of files) {
      const file = path.resolve(this.o.root, rel);
      const entry = this.files.get(file);
      if (!entry) {
        continue;
      }
      entry.base = baseline(file);
      if (
        entry.base == null &&
        (entry.kind === 'module' || entry.kind === 'public')
      ) {
        this.files.delete(file);
      }
    }
  }

  /** A config restart failed: until the restart set's content changes, `check` answers `restartFailed`. */
  restartFailed(file: string, log: string[]): void {
    this.failed = { hash: this.configHash(), file, log };
  }

  /**
   * Vite clears its tsconfig cache only in its own watcher handler: wait (bounded) until the watcher has reported
   * each changed tsconfig*.json, so a reload doesn't meet the old compiler options.
   */
  async waitForWatcher(changed: string[], timeoutMs = 2000): Promise<void> {
    const files = changed
      .filter((rel) => TSCONFIG.test(rel))
      .map((rel) => path.resolve(this.o.root, rel));
    const end = Date.now() + timeoutMs;
    const seen = (file: string) =>
      (this.watched.get(file) ?? 0) >= (statFile(file)?.mtimeMs ?? 0) - 1000;
    while (!files.every(seen) && Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  private configHash(): string {
    const hash = createHash('sha1');
    for (const [file, entry] of this.files) {
      if (entry.kind === 'restart') {
        hash.update(`${file}\0${hashFile(file)}\0`);
      }
    }
    return hash.digest('hex');
  }

  private relative(file: string): string {
    return path.relative(this.o.root, file).split(path.sep).join('/');
  }
}

/** Baselines a public file as it is served (called from the plugin's first middleware, before Vite's public one). */
export function trackPublicRequest(
  tracker: FileTracker | null,
  publicDir: string | undefined,
  req: { method?: string; url?: string },
): void {
  if (
    !tracker ||
    !publicDir ||
    (req.method !== 'GET' && req.method !== 'HEAD')
  ) {
    return;
  }
  try {
    const pathname = decodeURIComponent(
      new URL(req.url ?? '/', 'http://x').pathname,
    );
    const file = path.join(publicDir, pathname);
    if (isInside(publicDir, file)) {
      tracker.served(file);
    }
  } catch {}
}

/** This process's current generation tracker. Vite restarts in-process and keeps this module loaded. */
let currentGeneration: FileTracker | null = null;

/**
 * Makes `tracker` the current generation. After an in-process restart (Vite's own, on a config edit seen by its
 * watcher before any command) it returns the restart-set files that changed under the previous generation (`[]`
 * when it can't tell), so the first command on the new server can say it restarted; on a first generation, null.
 */
export function nextGeneration(tracker: FileTracker): string[] | null {
  const previous = currentGeneration;
  currentGeneration = tracker;
  if (!previous) {
    return null;
  }
  const check = previous.check();
  return check.restart ? check.because : [];
}

/** The last `count` lines Vite's logger printed (a failed restart's `log`), ANSI colours stripped. */
export function recentServerLines(
  logger: Pick<Logger, 'info' | 'warn' | 'error'> | undefined,
  count = 20,
): () => string[] {
  const lines: string[] = [];
  for (const level of logger ? (['info', 'warn', 'error'] as const) : []) {
    const original = logger![level].bind(logger) as Logger['error'];
    logger![level] = (msg: string, options?: LogErrorOptions) => {
      const error = options?.error;
      const text = `${msg}${error?.message ? `\n${error.message}` : ''}`;
      // eslint-disable-next-line no-control-regex
      lines.push(...text.replace(/\x1b\[[0-9;]*m/g, '').split('\n'));
      lines.splice(0, Math.max(0, lines.length - count));
      original(msg, options);
    };
  }
  return () => [...lines];
}
