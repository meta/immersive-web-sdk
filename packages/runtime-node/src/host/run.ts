/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * An agent-time run on disk: `.iwsdk/runtime/clock/run-<k>/` with its journal, storage directory and per-page
 * capture directories, retention of old runs, the image budget, and the session's HTTP cache. Pure file handling,
 * owned by one {@link NodeSession} (session.ts), which is the only writer.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { formatHeader } from './journal.js';

/** Images, trace files and storage are kept for this many runs; journals for every run. */
const RETAINED_RUNS = 5;
/** Per-run image budget. */
const RUN_IMAGE_BYTES_CAP = 2 * 1024 * 1024 * 1024;
/** The HTTP cache's size cap (an IWSDK app's module graph is about 85-110 MB). */
const HTTP_CACHE_CAP_BYTES = 256 * 1024 * 1024;
/** Pseudo filesystems where a directory can't be created (Node's recursive mkdir loops forever under /proc). */
const PSEUDO_FS_ROOTS = ['/proc', '/sys', '/dev'];

/** Errors with a stable `clock_*` code, answered as JSON-RPC errors. */
export class ClockHostError extends Error {
  /** `not_executed` unless `details.outcome` says otherwise (a clock refusal changes nothing). */
  readonly outcome: string;
  constructor(
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.outcome =
      typeof details?.outcome === 'string' ? details.outcome : 'not_executed';
  }
}

/** Any failure as a JSON-RPC error body: the session's own refusals, the child's request errors, the rest. */
export function errorBody(error: unknown): Record<string, unknown> {
  const e = error as {
    code?: unknown;
    message?: unknown;
    outcome?: unknown;
    retryable?: unknown;
  } | null;
  const own = error instanceof ClockHostError;
  return {
    error: {
      code: own ? -32010 : -32000,
      message: typeof e?.message === 'string' ? e.message : String(error),
      data: {
        ...(own ? error.details : {}),
        code: typeof e?.code === 'string' ? e.code : 'runtime_error',
        outcome: typeof e?.outcome === 'string' ? e.outcome : 'outcome_unknown',
        ...(typeof e?.retryable === 'boolean'
          ? { retryable: e.retryable }
          : {}),
      },
    },
  };
}

/** A request the child never got (its channel had closed): nothing ran. */
export function notDelivered(error: unknown): ClockHostError | null {
  const e = error as { code?: string; sent?: boolean } | null;
  return e?.code === 'runtime_exited' && e.sent === false
    ? pageReplaced(
        'The page was lost (its runtime crashed or was killed) before this reached it: nothing ran. Retry when `iwsdk clock status` shows the fresh page.',
        'not_executed',
      )
    : null;
}

export function pageReplaced(
  message = 'The page went away while this ran (it navigated, crashed or hung and was stopped).',
  outcome = 'applied',
): ClockHostError {
  return new ClockHostError('clock_page_replaced', message, {
    outcome,
    retryable: false,
  });
}

export interface RunState {
  run: number;
  dir: string;
  journalFile: string;
  storageDir: string;
  seed: number;
  /** The current page's number (0 before the first load). */
  page: number;
  /** App time of the run's earlier pages (the Date base of the next page). */
  appMsBefore: number;
  advance: number;
  commands: number;
  lastAdvance: {
    advance: number;
    stop: { reason: string; page: number; frame: number };
    exit: number;
    file: string;
  } | null;
  last: string[];
}

/**
 * `--output-dir`: resolved, refused under pseudo filesystems, created one segment at a time (never Node's recursive
 * mkdir, which spins on some of them) and checked writable. Throws `clock_bad_output_dir` before anything runs.
 */
export function prepareOutputDir(dir: string): string {
  const resolved = path.resolve(dir);
  const refuse = (why: string): never => {
    throw new ClockHostError(
      'clock_bad_output_dir',
      `--output-dir ${dir}: ${why}. Nothing ran; pass a directory you can write to (or leave it out for the run's own).`,
    );
  };
  const under = (p: string) =>
    PSEUDO_FS_ROOTS.some((root) => p === root || p.startsWith(`${root}/`));
  if (under(resolved)) {
    refuse('is on a system pseudo filesystem');
  }
  // The deepest part that exists, with symlinks resolved, decides where the rest is created.
  const missing: string[] = [];
  let existing = resolved;
  while (!fs.existsSync(existing)) {
    missing.unshift(path.basename(existing));
    const parent = path.dirname(existing);
    if (parent === existing) {
      break;
    }
    existing = parent;
  }
  let real: string;
  try {
    real = fs.realpathSync(existing);
  } catch (error) {
    return refuse(error instanceof Error ? error.message : String(error));
  }
  if (under(real)) {
    refuse(`resolves to ${real}, a system pseudo filesystem`);
  }
  if (!fs.statSync(real).isDirectory()) {
    refuse(`${real} is not a directory`);
  }
  let current = real;
  for (const segment of missing) {
    current = path.join(current, segment);
    try {
      fs.mkdirSync(current);
    } catch (error) {
      if ((error as { code?: string }).code !== 'EEXIST') {
        refuse(error instanceof Error ? error.message : String(error));
      }
    }
  }
  try {
    fs.accessSync(current, fs.constants.W_OK);
  } catch {
    refuse(`${current} is not writable`);
  }
  return resolved;
}

/** The workspace's commit and dirty files for the journal header (`commit: unknown` outside git). */
export function gitCommit(root: string): {
  sha: string | null;
  dirty: string[];
} {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    const status = execFileSync('git', ['status', '--porcelain', '--', '.'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .split('\n')
      .map((l) => l.slice(3).trim())
      // Paths are from the repository's root, which can be above the workspace.
      .filter((l) => l && !/(^|\/)\.iwsdk\//.test(l));
    return { sha: sha || null, dirty: status.slice(0, 20) };
  } catch {
    return { sha: null, dirty: [] };
  }
}

export interface RunStoreOptions {
  workspaceRoot: string;
  setup: string;
  device: string;
  versions(): string;
}

/** The runs of one workspace, the current one, and the session's HTTP cache. */
export class RunStore {
  run: RunState | null = null;

  /** One directory per dev server for the cache entries that revalidate (see httpCacheDir). */
  private readonly httpCacheKey = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;

  constructor(private readonly o: RunStoreOptions) {}

  get clockRoot(): string {
    return path.join(this.o.workspaceRoot, '.iwsdk', 'runtime', 'clock');
  }

  pageDir(run: RunState, page: number): string {
    return path.join(run.dir, `p${page}`);
  }

  /** Starts the next run (empty storage, page 0, a journal with its header). */
  newRun(seed: number): RunState {
    const root = this.clockRoot;
    fs.mkdirSync(root, { recursive: true });
    const existing = fs
      .readdirSync(root)
      .map((name) => /^run-(\d+)$/.exec(name))
      .filter((m): m is RegExpExecArray => m != null)
      .map((m) => Number(m[1]));
    const number = (existing.length ? Math.max(...existing) : 0) + 1;
    const dir = path.join(root, `run-${number}`);
    const storageDir = path.join(dir, 'storage');
    fs.mkdirSync(storageDir, { recursive: true });
    const journalFile = path.join(dir, 'journal.log');
    fs.writeFileSync(
      journalFile,
      formatHeader({
        setup: this.o.setup,
        device: this.o.device,
        seed,
        commit: gitCommit(this.o.workspaceRoot),
        versions: this.o.versions(),
      }) + '\n',
    );
    this.run = {
      run: number,
      dir,
      journalFile,
      storageDir,
      seed,
      page: 0,
      appMsBefore: 0,
      advance: 0,
      commands: 0,
      lastAdvance: null,
      last: [],
    };
    return this.run;
  }

  /** Lines held back while set (see holding). */
  private held: string[] | null = null;

  /** Appends a line to the current run's journal (or holds it, see holding). */
  append(line: string): void {
    if (this.held) {
      this.held.push(line);
    } else if (this.run) {
      fs.appendFileSync(this.run.journalFile, `${line}\n`);
    }
  }

  /**
   * Runs `fn` with the lines it writes held back (a page comment of the load an advance's navigation does), so that
   * the caller can write its own lines first, then these.
   */
  async holding<T>(
    fn: () => Promise<T>,
  ): Promise<{ value: T; held: string[] }> {
    const outer = this.held;
    const held: string[] = [];
    this.held = held;
    try {
      return { value: await fn(), held };
    } catch (error) {
      // A failed load's lines (its `no page` comment) still go to the journal, in order.
      throw Object.assign(error as object, { held });
    } finally {
      this.held = outer;
    }
  }

  /** A command line: counted, kept for `clock status.journal.last`, appended. */
  appendCommand(line: string): void {
    if (!this.run) {
      return;
    }
    this.run.commands++;
    this.run.last.push(line);
    if (this.run.last.length > 10) {
      this.run.last.shift();
    }
    this.append(line);
  }

  imageBudgetExceeded(run: RunState): boolean {
    let total = 0;
    try {
      for (const page of fs.readdirSync(run.dir)) {
        if (!/^p\d+$/.test(page)) {
          continue;
        }
        const dir = path.join(run.dir, page);
        for (const file of fs.readdirSync(dir)) {
          if (file.endsWith('.png')) {
            total += fs.statSync(path.join(dir, file)).size;
          }
        }
      }
    } catch {
      return false;
    }
    return total > RUN_IMAGE_BYTES_CAP;
  }

  /**
   * The HTTP cache of the page loads (runtime-node child/http-cache.ts). Responses Vite marks `immutable` (the
   * optimized dependencies, `?v=<hash>` URLs) are kept across dev servers in `shared/`: their URL changes whenever
   * their content does. The rest (revalidated with an ETag) lives in this dev server's own directory, so a new
   * `dev up` never serves an entry an earlier server answered. Off with IWSDK_CLOCK_HTTP_CACHE=0.
   */
  httpCacheDir(): string | null {
    if (process.env.IWSDK_CLOCK_HTTP_CACHE === '0') {
      return null;
    }
    return path.join(this.clockRoot, 'http-cache', this.httpCacheKey);
  }

  /** `shared/`: immutable entries kept across dev servers (see httpCacheDir). */
  sharedHttpCacheDir(): string | null {
    if (process.env.IWSDK_CLOCK_HTTP_CACHE === '0') {
      return null;
    }
    return path.join(this.clockRoot, 'http-cache', 'shared');
  }

  /**
   * Keeps the HTTP cache under HTTP_CACHE_CAP_BYTES: before a page load, the least recently written entries go
   * until it is under 3/4 of the cap (a dependency re-optimization changes every `?v=` URL, leaving old entries).
   */
  capHttpCache(): void {
    const dirs = [this.httpCacheDir(), this.sharedHttpCacheDir()].filter(
      (d): d is string => d != null,
    );
    let files: Array<{ file: string; size: number; mtimeMs: number }> = [];
    const walk = (d: string) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const file = path.join(d, entry.name);
        if (entry.isDirectory()) {
          walk(file);
        } else {
          const stat = fs.statSync(file);
          files.push({ file, size: stat.size, mtimeMs: stat.mtimeMs });
        }
      }
    };
    for (const dir of dirs) {
      try {
        walk(dir);
      } catch {
        // no cache yet
      }
    }
    let total = files.reduce((sum, f) => sum + f.size, 0);
    if (total <= HTTP_CACHE_CAP_BYTES) {
      return;
    }
    files = files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const f of files) {
      if (total <= (HTTP_CACHE_CAP_BYTES * 3) / 4) {
        break;
      }
      fs.rmSync(f.file, { force: true });
      total -= f.size;
    }
  }

  /** `dev down` / `dev restart`: this dev server's own cache directory goes with it (`shared/` stays). */
  dropHttpCache(): void {
    const dir = this.httpCacheDir();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Retention: journals of every run; images, traces and storage of the last 5; other servers' cache dirs. */
  pruneRuns(): void {
    const root = this.clockRoot;
    const caches = path.join(root, 'http-cache');
    try {
      for (const name of fs.readdirSync(caches)) {
        if (name !== this.httpCacheKey && name !== 'shared') {
          fs.rmSync(path.join(caches, name), { recursive: true, force: true });
        }
      }
    } catch {
      // no cache yet
    }
    let names: string[];
    try {
      names = fs.readdirSync(root);
    } catch {
      return;
    }
    const runs = names
      .map((name) => ({
        name,
        n: Number(/^run-(\d+)$/.exec(name)?.[1] ?? NaN),
      }))
      .filter((r) => Number.isFinite(r.n))
      .sort((a, b) => b.n - a.n);
    for (const old of runs.slice(RETAINED_RUNS)) {
      const dir = path.join(root, old.name);
      for (const entry of fs.readdirSync(dir)) {
        if (entry !== 'journal.log') {
          fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
        }
      }
    }
  }
}
