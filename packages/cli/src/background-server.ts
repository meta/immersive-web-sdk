/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Starts a background server on Windows so that it holds none of this process's handles.
 *
 * PowerShell gives the commands it runs an extra inheritable copy of its output pipe. Node hides only its own stdio from
 * child processes, so a detached server kept that copy, and whoever read the command's output never saw it end. A
 * process started through the Windows shell (`Start-Process`) inherits nothing. It runs a small launcher, which starts
 * the server with its output in the log file, writes down the server's PID and exits.
 */

import { type ChildProcess, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isRuntimeProcessAlive } from './runtime-files.js';

export interface BackgroundServer {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  logPath: string;
  shell?: boolean;
}

/** The launcher's source. It reads the server's environment from its own. */
export function launcherSource(
  { command, args, cwd, logPath, shell }: BackgroundServer,
  resultFile: string,
): string {
  const spec = { command, args, cwd, logPath, shell: shell === true };
  return `const { spawn } = require('node:child_process');
const { openSync, renameSync, writeFileSync } = require('node:fs');
const s = ${JSON.stringify(spec)};
const result = ${JSON.stringify(resultFile)};
const report = (value) => {
  writeFileSync(result + '.tmp', JSON.stringify(value));
  renameSync(result + '.tmp', result);
};
try {
  const log = openSync(s.logPath, 'a');
  const child = spawn(s.command, s.args, {
    cwd: s.cwd, detached: true, shell: s.shell, stdio: ['ignore', log, log], windowsHide: true,
  });
  child.once('error', (error) => report({ error: String(error) }));
  child.once('spawn', () => { report({ pid: child.pid }); child.unref(); });
} catch (error) {
  report({ error: String(error) });
}
`;
}

/** The PowerShell command that runs `node <script>` through the Windows shell. */
export function startProcessCommand(node: string, script: string): string {
  const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
  return `$ErrorActionPreference = 'Stop'; Start-Process -FilePath ${literal(node)} -ArgumentList ${literal(`"${script}"`)} -WindowStyle Hidden`;
}

const runPowerShell = (script: string, env: NodeJS.ProcessEnv) =>
  new Promise<void>((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        startProcessCommand(process.execPath, script),
      ],
      { env, windowsHide: true, timeout: 30_000 },
      (error, _stdout, stderr) =>
        error ? reject(new Error(stderr.trim() || error.message)) : resolve(),
    );
  });

/**
 * Starts the server and answers its process, as far as callers use one: `pid`, `unref` and an `exit` event. The exit
 * code is not known.
 */
export async function spawnBackgroundServer(
  server: BackgroundServer,
  launch: (
    script: string,
    env: NodeJS.ProcessEnv,
  ) => Promise<void> = runPowerShell,
): Promise<ChildProcess> {
  const dir = mkdtempSync(path.join(tmpdir(), 'iwsdk-start-'));
  try {
    const script = path.join(dir, 'launch.cjs');
    const resultFile = path.join(dir, 'result.json');
    writeFileSync(script, launcherSource(server, resultFile));
    await launch(script, server.env);
    const deadline = Date.now() + 30_000;
    while (!existsSync(resultFile)) {
      if (Date.now() > deadline) {
        throw new Error('the server launcher did not answer within 30 s');
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const result = JSON.parse(readFileSync(resultFile, 'utf8')) as {
      pid?: number;
      error?: string;
    };
    if (typeof result.pid !== 'number') {
      throw new Error(result.error ?? 'the server did not start');
    }
    return watchProcess(result.pid);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function watchProcess(pid: number): ChildProcess {
  const watched = Object.assign(new EventEmitter(), {
    pid,
    exitCode: null as number | null,
    signalCode: null,
    unref() {},
    kill: (signal?: NodeJS.Signals | number) => process.kill(pid, signal),
  });
  const timer = setInterval(() => {
    if (!isRuntimeProcessAlive(pid)) {
      clearInterval(timer);
      watched.emit('exit', null, null);
      watched.emit('close', null, null);
    }
  }, 250);
  timer.unref();
  return watched as unknown as ChildProcess;
}
