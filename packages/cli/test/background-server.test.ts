/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  spawnBackgroundServer,
  startProcessCommand,
} from '../src/background-server.js';
import { logTailCommand, portOwnerCommand } from '../src/envelope.js';

const dir = mkdtempSync(path.join(tmpdir(), "iwsdk background's "));
const pids: number[] = [];
afterEach(() => {
  for (const pid of pids.splice(0)) {
    try {
      process.kill(pid);
    } catch {
      // It has ended.
    }
  }
});

/** What Start-Process does on Windows: run the launcher in a process of its own. */
const launch = (script: string, env: NodeJS.ProcessEnv) =>
  new Promise<void>((resolve, reject) => {
    execFile(process.execPath, [script], { env }, (error) =>
      error ? reject(error) : resolve(),
    );
  });

const server = (code: string) => ({
  command: process.execPath,
  args: ['-e', code],
  cwd: dir,
  env: { ...process.env, SERVER_GREETING: 'hello' },
  logPath: path.join(dir, 'server.log'),
});

describe('spawnBackgroundServer', () => {
  it('starts the server with its folder, environment and log, and answers its PID', async () => {
    const child = await spawnBackgroundServer(
      server(
        'console.log(process.pid, process.cwd(), process.env.SERVER_GREETING); setInterval(() => {}, 1000)',
      ),
      launch,
    );
    pids.push(child.pid!);
    let log = '';
    for (let i = 0; i < 100 && !log; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      log = readFileSync(path.join(dir, 'server.log'), 'utf8');
    }
    expect(log.trim()).toBe(`${child.pid} ${dir} hello`);
  });

  it('tells when the server ends', async () => {
    const child = await spawnBackgroundServer(server(''), launch);
    await new Promise((resolve) => child.once('exit', resolve));
  });

  it('fails when the server cannot start', async () => {
    await expect(
      spawnBackgroundServer(
        { ...server(''), command: path.join(dir, 'missing') },
        launch,
      ),
    ).rejects.toThrow('ENOENT');
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('Windows command lines', () => {
  it('quotes paths for PowerShell', () => {
    expect(startProcessCommand("C:\\O'Brien\\node.exe", 'C:\\a b\\l.cjs')).toBe(
      `$ErrorActionPreference = 'Stop'; Start-Process -FilePath 'C:\\O''Brien\\node.exe' -ArgumentList '"C:\\a b\\l.cjs"' -WindowStyle Hidden`,
    );
    expect(logTailCommand("C:\\O'Brien [1]\\dev.log", 'win32')).toBe(
      "Get-Content -LiteralPath 'C:\\O''Brien [1]\\dev.log' -Tail 40",
    );
    expect(portOwnerCommand('8081', 'win32')).toContain(
      'Get-NetTCPConnection -State Listen -LocalPort 8081',
    );
    expect(logTailCommand('/tmp/dev.log', 'linux')).toBe(
      'tail -n 40 /tmp/dev.log',
    );
  });
});
