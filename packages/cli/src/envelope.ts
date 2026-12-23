/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The node-agent answer (DESIGN §6): `{ok, summary, data|error, session?, notes?}`, the summary lines, the stream rule
 * for progress (§6.2) and `next` lines (§3.6).
 */
import { fstatSync } from 'fs';
import { hostname } from 'os';
import path from 'path';
import { isatty } from 'tty';
import { cliBin } from './cli-profile.js';

type Rec = Record<string, any>;
const isRec = (v: unknown): v is Rec =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------------------------------------------------------
// Streams (§6.2): progress only when stderr is a TTY or a different file from stdout.

type StatFn = (fd: number) => { dev: number; ino: number };
export function progressAllowed(
  tty: (fd: number) => boolean = isatty,
  stat: StatFn = fstatSync,
): boolean {
  if (tty(2)) {
    return true;
  }
  try {
    const out = stat(1);
    const err = stat(2);
    // ino 0 (Windows pipes) can't be told apart: treat as the same file.
    return !(
      out.ino === 0 ||
      err.ino === 0 ||
      (out.dev === err.dev && out.ino === err.ino)
    );
  } catch {
    return false;
  }
}

let allowed: boolean | undefined;
/** A progress line on stderr, under the §6.2 rule. */
export function progress(stderr: NodeJS.WritableStream, line: string): void {
  allowed ??= progressAllowed();
  if (allowed) {
    stderr.write(`[iwsdk] ${line}\n`);
  }
}

/** Node's own warnings follow the same rule, so they never land in a merged JSON stream. */
export function installWarningRule(stderr: NodeJS.WritableStream): void {
  process.removeAllListeners('warning');
  process.on('warning', (w) => progress(stderr, `${w.name}: ${w.message}`));
}

// ---------------------------------------------------------------------------------------------------------------
// `next` lines (§3.6): the front end passes how its caller runs it (`runCli`'s `bin`, e.g. `npx @iwsdk/dev`).

function quote(word: string, platform = process.platform): string {
  if (/^[\w@%+=:,./-]+$/.test(word)) {
    return word;
  }
  const apostrophe = platform === 'win32' ? "''" : "'\\''";
  return `'${word.replaceAll("'", apostrophe)}'`;
}

/** Format a re-run line for the host. PowerShell 5.1 has no &&. Never run in the wrong folder. */
export function inProject(
  root: string | null,
  command: string,
  onSuccess?: string,
  platform = process.platform,
): string {
  if (platform === 'win32') {
    const run = onSuccess
      ? `${command}; if ($LASTEXITCODE -eq 0) { ${onSuccess} }`
      : command;
    return root
      ? `if (Set-Location -LiteralPath ${quote(root, platform)} -PassThru) { ${run} }`
      : run;
  }
  const dir = root === '<projectRoot>' ? root : root && quote(root, platform);
  return [dir && `cd ${dir}`, command, onSuccess].filter(Boolean).join(' && ');
}

/** Shows the end of a log, in the host's own shell. */
export function logTailCommand(
  logPath: string,
  platform = process.platform,
): string {
  return platform === 'win32'
    ? `Get-Content -LiteralPath ${quote(logPath, platform)} -Tail 40`
    : `tail -n 40 ${quote(logPath, platform)}`;
}

/** Finds the process that listens on a port, in the host's own shell. */
export function portOwnerCommand(
  port: string,
  platform = process.platform,
): string {
  return platform === 'win32'
    ? `Get-Process -Id (Get-NetTCPConnection -State Listen -LocalPort ${port}).OwningProcess`
    : `lsof -nP -iTCP:${port} -sTCP:LISTEN`;
}

/** A command to run in the project, then `onSuccess` if it succeeds. */
export function nextLine(
  root: string | null,
  argv: string[],
  onSuccess?: string[],
  platform = process.platform,
): string {
  const line = (words: string[]) =>
    `${cliBin()} ${words.map((word) => quote(word, platform)).join(' ')}`;
  return inProject(root, line(argv), onSuccess && line(onSuccess), platform);
}

// ---------------------------------------------------------------------------------------------------------------
// Summaries (§6.1).

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;
const hhmm = (iso: string) => new Date(iso).toTimeString().slice(0, 5);
const show = (v: unknown) =>
  typeof v === 'string' ? `'${v}'` : JSON.stringify(v);

/** `clock advance`: stop reason, frames, the condition's plain outcome, the first app error, sounds, last image. */
export function advanceSummary(
  report: Rec,
  params: Rec,
  root: string,
  threwOnLoad = false,
): string {
  const stop = report.stop ?? {};
  const len = String(params.length ?? '');
  const from = report.from?.frame;
  const to = report.to?.frame ?? stop.frame;
  // A condition can end the advance early: then say how far it ran, not the length asked for.
  const frames =
    typeof from === 'number' && typeof to === 'number' ? to - from : null;
  const parts: string[] = [
    stop.reason === 'condition' && frames != null
      ? `Ran ${plural(frames, 'frame')} (of ${len}) to frame ${to}`
      : `Ran ${len} to frame ${to}`,
  ];
  const until: string[] = Array.isArray(params.until) ? params.until : [];
  if (stop.reason === 'condition') {
    const fired = (stop.fired ?? [])[0];
    parts.push(
      `the condition \`${fired?.condition ?? until[0]}\` held at frame ${stop.frame}${fired?.trueAtStart ? ' (already true at the start)' : ''}`,
    );
  } else if (stop.reason === 'duration' && until.length > 0) {
    const unmet = (stop.unmet ?? [])[0];
    const last =
      unmet && 'last' in unmet
        ? ` (last value: ${show(unmet.last)} at frame ${stop.frame})`
        : '';
    parts.push(
      `the condition \`${unmet?.condition ?? until.join('` or `')}\` did NOT happen within ${len}${last}`,
    );
  } else if (['cancelled', 'wall_budget', 'navigation'].includes(stop.reason)) {
    const ran =
      report.to?.timeMs != null && report.from?.timeMs != null
        ? `${seconds(report.to.timeMs - report.from.timeMs)} of `
        : '';
    const why = {
      cancelled: 'cancelled',
      wall_budget: 'wall budget',
      navigation: 'the page navigated',
    }[stop.reason as string];
    parts.push(
      `stopped early: ${why} after ${ran}${len} (frames ${from}-${to})`,
    );
  } else if (stop.reason === 'stalled' || stop.reason === 'crashed') {
    parts.push(
      `the app ${stop.reason} at frame ${stop.frame}; a fresh page loaded (data.stop.stack)`,
    );
  }
  const errors: Rec[] = Array.isArray(report.errors) ? report.errors : [];
  if (errors.length > 0) {
    const e = errors[0];
    const at =
      (stop.fired ?? []).find((f: Rec) => f.condition?.startsWith('error'))
        ?.at ?? e.at;
    parts.push(
      `the app threw at frame ${e.frame}: ${e.name ? `${e.name}: ` : ''}${e.message}${at ? ` at ${at}` : ''}${errors.length > 1 ? ` (+${errors.length - 1} more)` : ''}`,
    );
  } else {
    parts.push(threwOnLoad ? 'no app error in these frames' : 'no app error');
  }
  if (Array.isArray(report.audio) && report.audio.length > 0) {
    parts.push(`${plural(report.audio.length, 'sound')} started`);
  }
  const files: string[] = report.capture?.files ?? [];
  const exit = report.exit ? ` Exit ${report.exit}.` : '';
  const image = files.length
    ? ` Last frame: ${path.relative(root, files[files.length - 1])}`
    : '';
  return `${parts.join('; ')}.${exit}${image}`;
}

/** The generic line: the command and its top-level counts ("ecs find: 4 entities (Pad 1, Pad 2, Pad 3, …)"). */
export function genericSummary(command: string, data: unknown): string {
  if (isRec(data) && typeof data.screenshotPath === 'string') {
    return `${command}: ${data.screenshotPath}`;
  }
  if (isRec(data) && typeof data.verdict === 'string') {
    return `${command}: ${data.verdict}`;
  }
  // A list of records is counted (ecs find's entities); number tuples and empty lists are values, not lists.
  const entry = Array.isArray(data)
    ? (['items', data] as const)
    : isRec(data)
      ? Object.entries(data).find(
          ([, v]) => Array.isArray(v) && v.some((item) => isRec(item)),
        )
      : undefined;
  if (!entry && isRec(data) && typeof data.total === 'number') {
    return `${command}: ${data.total} found`;
  }
  if (!entry) {
    return `${command}: done`;
  }
  const [key, list] = entry as [string, unknown[]];
  const names = list
    .map((v) => (isRec(v) ? v.name : null))
    .filter((n) => typeof n === 'string');
  const shown = names.length
    ? ` (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''})`
    : '';
  const noun =
    list.length === 1 ? key.replace(/ies$/, 'y').replace(/s$/, '') : key;
  return `${command}: ${list.length} ${noun}${shown}`;
}

/** What this command's session event did, in words (the start of the summary). */
export function eventSummary(s: Rec | undefined): string | null {
  const event = eventText(s);
  const errors: Rec[] = s?.loadErrors ?? [];
  if (!event || !errors.length) {
    return event;
  }
  const [e] = errors as [Rec];
  return `${event}, but the app THREW while it loaded: ${e.name ? `${e.name}: ` : ''}${e.message}${e.at ? ` at ${e.at}` : ''}${errors.length > 1 ? ` (+${errors.length - 1} more in session.loadErrors)` : ''}`;
}

function eventText(s: Rec | undefined): string | null {
  if (!s?.event) {
    return null;
  }
  if (s.event === 'started') {
    const ready =
      s.readyFrame != null
        ? ` (ready at frame ${s.readyFrame}${s.startMs != null ? ` in ${seconds(s.startMs)}` : ''})`
        : '';
    return s.previous?.ended === 'idle'
      ? `The previous session stopped (idle since ${hhmm(s.previous.at)}); started a new run${ready}: XR, inputs and state are reset`
      : `Started the app${ready}`;
  }
  if (s.event === 'attached') {
    return `Attached to the running app (${s.appUrl})`;
  }
  if (s.event === 'restarted') {
    return `Restarted the server (${(s.because ?? []).join(', ') || s.restart} changed): a new run, XR, inputs and state are reset`;
  }
  const because: string[] = s.because ?? [];
  if (s.event === 'updated') {
    return `Applied your edit (${because.join(', ')}) in place on page ${s.page}: entities, components and XR are kept`;
  }
  const bits = [
    because.length
      ? `Applied your edit (${because.join(', ')}) on a fresh page`
      : 'Loaded a fresh page',
  ];
  if (s.xr === 're-entered') {
    bits.push(`re-entered XR${s.inputMode ? ` (${s.inputMode} mode)` : ''}`);
  }
  if (s.xr === 're-enter failed') {
    const e = (s.xrErrors ?? [])[0];
    bits.push(
      `could NOT re-enter XR${e ? `: ${e.message ?? e}${e.at ? ` at ${e.at}` : ''}` : ''}`,
    );
  }
  if (s.xr === 'not re-entered') {
    bits.push(`did not re-enter XR${s.xrReason ? ` (${s.xrReason})` : ''}`);
  }
  const dropped: string[] = s.droppedInputs ?? [];
  if (dropped.length) {
    bits.push(
      `dropped ${plural(dropped.length, 'queued input')} (${dropped.join(', ')})`,
    );
  }
  if (s.posesReset) {
    bits.push('device poses reset');
  }
  return bits.join(', ');
}

export function composeSummary(session: Rec | undefined, main: string): string {
  const event = eventSummary(session);
  return event
    ? `${event}; then ${main.charAt(0).toLowerCase()}${main.slice(1)}`
    : main;
}

/** An error's summary: its message plus the first next line. */
export function errorSummary(message: string, next?: string[]): string {
  return next?.length ? `${message} Next: ${next[0]}` : message;
}

/** `appUrl`, `appUrls` and `forPeople` of a session (HTTPS with a self-signed certificate). */
export function appUrls(
  session: { localUrl?: string; networkUrls?: string[] } | null,
  host = hostname(),
): Rec {
  if (!session?.localUrl) {
    return {};
  }
  const local = new URL(session.localUrl);
  const urls = [
    ...new Set([
      session.localUrl,
      ...(session.networkUrls ?? []),
      `${local.protocol}//${host}:${local.port}/`,
    ]),
  ];
  return {
    appUrl: session.localUrl,
    appUrls: urls,
    forPeople: `Open ${urls[urls.length - 1]} in your own browser to play the app${local.protocol === 'https:' ? ' (self-signed certificate: accept the warning once)' : ''}. That page runs in real time; the agent's frozen page is separate.`,
  };
}
