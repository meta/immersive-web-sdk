/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Advance and boot reports (CLI-HELP Part 1 "the report"): built from a child's segment result and written next to
 * the page's captures, plus the segment the session makes up when a child died without answering.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  type CaptureMode,
  type ClockChildStatus,
  type ClockError,
  type ClockFired,
  type ClockSegmentResult,
  type ClockStop,
  parseCapture,
  parseLength,
  parseWallBudget,
} from '../clock-protocol.js';
import {
  formatCommand,
  formatResult,
  type JournalOperations,
  type ResultLine,
} from './journal.js';
import { ClockHostError } from './run.js';

/** `clock advance` parameters as the CLI sends them. */
export interface AdvanceRequestParams {
  length?: unknown;
  until?: string[];
  trace?: string[];
  capture?: string;
  wallBudget?: string;
  outputDir?: string;
  allowUnloaded?: boolean;
}

/** An advance's parameters, checked (`clock_bad_length`, `clock_bad_condition`, `invalid_params`) before it runs. */
export function parseAdvanceParams(
  params: AdvanceRequestParams,
  wallBudget = params.wallBudget,
): {
  length: ReturnType<typeof parseLength>;
  wallBudgetMs: number;
  capture: ReturnType<typeof parseCapture>;
} {
  let parsed;
  try {
    parsed = {
      length: parseLength(String(params.length ?? '')),
      wallBudgetMs:
        wallBudget == null
          ? DEFAULT_WALL_BUDGET_MS
          : parseWallBudget(String(wallBudget)),
      capture: parseCapture(params.capture),
    };
  } catch (error) {
    throw new ClockHostError(
      (error as { code?: string }).code === 'invalid_params'
        ? 'invalid_params'
        : 'clock_bad_length',
      error instanceof Error ? error.message : String(error),
    );
  }
  for (const [flag, list] of [
    ['--until', params.until],
    ['--trace', params.trace],
  ] as const) {
    const text = (list ?? []).find((t) => /[\r\n]/.test(t));
    if (text != null) {
      throw new ClockHostError(
        'clock_bad_condition',
        `${flag} "${text.split('\n')[0]}…" spans several lines; a condition is one line`,
      );
    }
  }
  return parsed;
}

/** An advance's journal lines: the command as it was sent, then how it ended. */
export function advanceJournalLines(
  operations: JournalOperations,
  params: AdvanceRequestParams,
  report: ClockReport,
  wallMs: number,
): string[] {
  return [
    formatCommand(operations, 'clock_advance', {
      length: params.length,
      until: params.until,
      trace: params.trace,
      wallBudget: params.wallBudget,
      allowUnloaded: params.allowUnloaded,
      capture: params.capture,
    }),
    formatResult({ ...resultLine(report), wallMs: Math.round(wallMs) }),
  ];
}

const DEFAULT_WALL_BUDGET_MS = 120_000;
/** Report arrays capped in the report (the files hold everything). */
const REPORT_LIST_CAP = 50;

export interface ClockReport {
  page: number;
  advance: number;
  exit: number;
  [key: string]: unknown;
}

/** Composes the contact sheet of an advance's captures (the dev server's image code: sharp). */
export type ContactSheetWriter = (
  images: Array<{ offset: number; bytes: Buffer; label: string }>,
  panel: { width: number; height: number },
  file: string,
) => Promise<void>;

/** Every error of a report's segment (the report lists the first 50): the result line's `errorCount`. */
const errorTotals = new WeakMap<ClockReport, number>();

/** Which exit table advances use: `classic` (CLI-HELP Part 1) or `v2` (the node-agent profile, DESIGN §6.3). */
export type ExitTable = 'classic' | 'v2';

/**
 * The advance exit codes. classic: 0 ran, 2 no `--until` held, 3 stopped early, 4 stalled/crashed/condition_error,
 * 5 an `error` condition fired. v2: 0 ran, 1 condition_error, 4 stalled/crashed, 5 any uncaught error in the advance.
 */
export function exitCode(
  stop: ClockStop,
  hasUntil: boolean,
  boot = false,
  table: ExitTable = 'classic',
  errorCount = 0,
): number {
  if (table === 'v2') {
    return stop.reason === 'stalled' || stop.reason === 'crashed'
      ? 4
      : stop.reason === 'condition_error'
        ? 1
        : errorCount > 0
          ? 5
          : 0;
  }
  switch (stop.reason) {
    case 'condition':
      return stop.errorFired ? 5 : 0;
    case 'duration':
      return hasUntil && !boot ? 2 : 0;
    case 'cancelled':
    case 'wall_budget':
    case 'navigation':
    case 'restart':
      return 3;
    case 'stalled':
    case 'crashed':
    case 'condition_error':
      return 4;
  }
}

/** `stop.fired[]`, an `error` condition's entry with the error's message and location. */
function firedWithErrors(
  fired: ClockFired[],
  errors: ClockError[],
  frame: number,
): unknown[] {
  const error = errors.find((e) => e.frame === frame) ?? errors[0];
  return fired.map((f) =>
    error && f.condition.split('&&').some((c) => /^\s*error\b/.test(c))
      ? {
          ...f,
          message: `${error.name}: ${error.message}`,
          at: error.at,
        }
      : f,
  );
}

/** A report as its journal result line. */
export function resultLine(report: ClockReport): ResultLine {
  const stop = report.stop as { reason: string; page: number; frame: number };
  const errors = report.errors as Array<{ name: string; message: string }>;
  const determinism = report.determinism as { digest: string | null };
  const cost = report.cost as { wallMs: number };
  return {
    exit: report.exit,
    stop: { reason: stop.reason, page: stop.page, frame: stop.frame },
    errorCount: errorTotals.get(report) ?? errors.length,
    firstError: errors[0] ? `${errors[0].name}: ${errors[0].message}` : null,
    wallMs: cost.wallMs,
    digest: determinism.digest,
  };
}

function normalizeCounts(
  counts: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {
    debug: 0,
    info: 0,
    log: 0,
    warn: 0,
    error: 0,
  };
  for (const [level, n] of Object.entries(counts)) {
    const key = level === 'trace' ? 'log' : level;
    out[key] = (out[key] ?? 0) + n;
  }
  return out;
}

/** `--capture` as journaled: `every:N` or `none`; the default `last` is left implicit (undefined). */
export function captureText(capture: CaptureMode): string | undefined {
  return capture.mode === 'every'
    ? `every:${capture.every}`
    : capture.mode === 'none'
      ? 'none'
      : undefined;
}

/**
 * Writes the report of a segment (an advance, or a page's boot: advance 0) and its files. The contact sheet, if any,
 * is on disk when this resolves.
 */
export async function writeReport(args: {
  segment: ClockSegmentResult;
  page: number;
  advance: number;
  until: string[];
  outputDir: string;
  fromPageFrame?: number;
  navigatedTo?: ClockReport | null;
  boot?: boolean;
  bootReloads?: number;
  detail?: string | null;
  contactSheet?: ContactSheetWriter;
  exitTable?: ExitTable;
}): Promise<ClockReport> {
  const { segment, page, advance, outputDir } = args;
  const stem = path.join(outputDir, `advance-${advance}`);
  const stop = segment.stop;
  // A boot that didn't reach ready exits 2, as `dev up` does (`--boot none`, frozen at frame 0 as asked, exits 0).
  const bootNotReady =
    args.boot === true &&
    segment.ready !== true &&
    !(stop.reason === 'duration' && segment.to.frame === 0);
  const table = args.exitTable ?? 'classic';
  const exit = exitCode(
    stop,
    args.until.length > 0 && !bootNotReady,
    args.boot === true,
    table,
    segment.errors.length,
  );
  // A boot that didn't reach ready did not do its job: classic 2 (as `dev up`), v2 1.
  const finalExit = bootNotReady
    ? Math.max(table === 'v2' ? 1 : 2, exit)
    : exit;
  const nav = args.navigatedTo;
  const logsFile = `${stem}-logs.jsonl`;
  fs.writeFileSync(
    logsFile,
    segment.logs.entries.map((e) => JSON.stringify(e)).join('\n') +
      (segment.logs.entries.length ? '\n' : ''),
  );
  let ecs: Record<string, unknown> | null = null;
  if (segment.ecs) {
    const ecsFile = `${stem}-ecs.json`;
    fs.writeFileSync(ecsFile, JSON.stringify(segment.ecs, null, 1));
    ecs = {
      changes: segment.ecs.changes.slice(0, REPORT_LIST_CAP),
      created: segment.ecs.created,
      destroyed: segment.ecs.destroyed,
      file: ecsFile,
    };
  }
  const capture: Record<string, unknown> = { ...segment.capture };
  if (segment.capture.files.length > 1 && args.contactSheet) {
    const sheet = `${stem}-sheet.png`;
    await args
      .contactSheet(
        segment.capture.files.slice(0, 64).map((file, i) => ({
          offset: i,
          bytes: fs.readFileSync(file),
          // `f000123.png` is frame 123; the end-of-advance image is the stop frame.
          label: `f${Number(/f(\d+)\.png$/.exec(path.basename(file))?.[1] ?? segment.to.frame)}`,
        })),
        {
          width: Math.max(1, segment.capture.width) * 2,
          height: Math.max(1, segment.capture.height) * 2,
        },
        sheet,
      )
      .then(
        () => {
          capture.sheet = sheet;
        },
        (error: unknown) => {
          capture.sheetError =
            error instanceof Error ? error.message : String(error);
        },
      );
  }
  const reportStop: Record<string, unknown> = {
    reason: stop.reason === 'restart' ? 'navigation' : stop.reason,
    page: nav ? nav.page : page,
    frame: nav ? (nav.stop as { frame: number }).frame : stop.frame,
    ...(stop.detail || args.detail
      ? { detail: stop.detail ?? args.detail }
      : {}),
    ...(args.fromPageFrame != null
      ? { fromPageFrame: args.fromPageFrame }
      : {}),
    ...(stop.stack ? { stack: stop.stack } : {}),
    ...(stop.error ? { error: stop.error } : {}),
    fired: firedWithErrors(stop.fired ?? [], segment.errors, stop.frame),
    unmet: stop.unmet ?? [],
  };
  const file = `${stem}.json`;
  const report: ClockReport = {
    page,
    advance,
    from: segment.from,
    to: nav ? nav.to : segment.to,
    frameRateHz: segment.frameRateHz,
    stop: reportStop,
    capture,
    errors: segment.errors.slice(0, REPORT_LIST_CAP),
    audio: (segment.audio ?? []).slice(0, REPORT_LIST_CAP),
    logs: {
      counts: normalizeCounts(segment.logs.counts),
      entries: segment.logs.entries.slice(0, REPORT_LIST_CAP),
      file: logsFile,
    },
    inputs: segment.inputs,
    pendingInputs: segment.pendingInputs,
    ecs,
    trace: segment.trace,
    codeChanged: segment.codeChanged,
    ...(segment.xrEnded
      ? {
          xrEnded: {
            frame: segment.xrEnded.frame,
            note: 'The XR session ended during this advance (an Exit button, session.end() or a page change). npx @iwsdk/cli xr enter starts a new one.',
          },
        }
      : {}),
    cost: segment.cost,
    determinism: { digest: segment.digest, notes: segment.notes },
    ...(args.boot
      ? { ready: segment.ready, bootReloads: args.bootReloads ?? 0 }
      : {}),
    file,
    exit: finalExit,
  };
  errorTotals.set(report, segment.errors.length);
  fs.writeFileSync(file, JSON.stringify(report, null, 1));
  return report;
}

/**
 * The segment of an advance whose child died without answering (the watchdog's kill after a stall, a crash): its
 * end is computed, never polled, so that the next page's Date base never depends on timing. The frame that
 * never ended follows `from` (where the advance started) at the page's rate.
 */
export function syntheticSegment(args: {
  reason: 'stalled' | 'crashed';
  frame: number;
  stack?: string;
  wallMs: number;
  detail?: string;
  from: { frame: number; timeMs: number };
  facts: ClockChildStatus | null;
}): ClockSegmentResult {
  const { reason, frame, stack, from, facts } = args;
  const rate = facts?.frameRateHz ?? 60;
  const toTimeMs =
    Math.round(
      (from.timeMs + Math.max(0, frame - from.frame) * (1000 / rate)) * 1000,
    ) / 1000;
  return {
    from,
    to: { frame, timeMs: toTimeMs },
    stop: {
      reason,
      frame,
      ...(args.detail ? { detail: args.detail } : {}),
      ...(stack != null
        ? { stack }
        : reason === 'stalled'
          ? { stack: 'no JS stack: the runtime stopped answering' }
          : {}),
    },
    frameRateHz: rate,
    ready: facts?.ready ?? false,
    errors: [],
    logs: { counts: {}, entries: [] },
    inputs: [],
    pendingInputs: facts?.pendingInputs ?? [],
    trace: [],
    ecs: null,
    capture: { files: [], width: 0, height: 0 },
    digest: null,
    cost: {
      wallMs: args.wallMs,
      frames: 0,
      drawnFrames: 0,
      framesPerWallSecond: 0,
      maxFrameWallMs: 0,
      settleWaitMs: 0,
      deliveries: 0,
      workerRounds: 0,
    },
    notes: [
      'The runtime was stopped and a fresh page loaded; storage writes of the last moments may be missing (the process was killed before it could flush).',
    ],
    codeChanged: facts?.codeChanged ?? null,
  };
}

/** The frame an advance of `length` ends by, from the page's facts at its start (agent-session.ts `advance`). */
export function endsByFrameAt(
  length: { unit: 'ms' | 'f'; value: number; absolute: boolean },
  facts: { frame: number; timeMs: number; frameRateHz: number },
): number {
  if (length.unit === 'f') {
    return length.absolute ? length.value : facts.frame + length.value;
  }
  const endMs = length.absolute ? length.value : facts.timeMs + length.value;
  return (
    facts.frame +
    Math.max(
      0,
      Math.ceil(((endMs - facts.timeMs) * facts.frameRateHz) / 1000 - 1e-6),
    )
  );
}

/**
 * A failure as one readable line: the `code: message` of a JSON-RPC error (an object, or
 * the JSON a CLI printed, possibly only its tail), else the text with its whitespace collapsed. At most 500 characters.
 */
export function oneLineError(error: unknown): string {
  const fromObject = (value: unknown): string | null => {
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const v = value as {
      code?: unknown;
      message?: unknown;
      data?: { code?: unknown };
      error?: unknown;
    };
    if (v.error !== undefined && typeof v.message !== 'string') {
      return fromObject(v.error);
    }
    if (typeof v.message !== 'string') {
      return null;
    }
    const code =
      typeof v.data?.code === 'string'
        ? v.data.code
        : typeof v.code === 'string'
          ? v.code
          : null;
    return code && !v.message.startsWith(code)
      ? `${code}: ${v.message}`
      : v.message;
  };
  let text: string | null = fromObject(error);
  if (text == null && typeof error === 'string') {
    const trimmed = error.trim();
    try {
      text = fromObject(JSON.parse(trimmed));
    } catch {
      // Not JSON as a whole; maybe the tail of it.
    }
    if (text == null) {
      const code = /"code"\s*:\s*"([a-z][a-z0-9_]*)"/.exec(trimmed)?.[1];
      const message = /"message"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(trimmed)?.[1];
      if (message) {
        try {
          const decoded = JSON.parse(message) as string;
          text = code ? `${code}: ${decoded}` : decoded;
        } catch {
          // Fall through to the plain text.
        }
      }
    }
    text ??= trimmed;
  }
  if (text == null) {
    try {
      text = JSON.stringify(error) ?? String(error);
    } catch {
      text = String(error);
    }
  }
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 500 ? `${line.slice(0, 499)}…` : line;
}
