#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Browser-free runtime smoke test for IWSDK apps.
//
//   node smoke/smoke.mjs <projectDir> [--seconds 3] [--strict] [--keep] [--out dir] [--verbose]
//
// Builds the app with its own Vite config into a temp dir, boots it in a
// child Node process under a hand-rolled DOM + stub WebGL2 (no browser, no
// GPU), drives ~3 s of 60 Hz frames, and prints a JSON report. Exits 1 on
// uncaught errors, a failed/hung World.create(), no frames, or a player rig /
// camera that drifts more than 2 m vertically (falling). UI panels that are
// outside the start view or mostly occluded are reported as warnings
// (failures with --strict). Exit 2 = build failed / not a project.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const projectDir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--seconds', '--out'].includes(args[i - 1])) ?? '.');
const seconds = Number(opt('--seconds', '3'));

if (!existsSync(path.join(projectDir, 'iwsdk.config.json')) && !existsSync(path.join(projectDir, 'vite.config.ts'))) {
  console.error(`smoke: ${projectDir} does not look like an IWSDK project`);
  process.exit(2);
}

const outDir = opt('--out') ? path.resolve(opt('--out')) : mkdtempSync(path.join(os.tmpdir(), 'iwsdk-smoke-'));
const t0 = Date.now();
let build;
try {
  build = await buildApp(projectDir, outDir);
} catch (error) {
  const report = { ok: false, stage: 'build', errors: [{ kind: 'build', message: String(error?.message ?? error).slice(0, 2000) }] };
  console.log(JSON.stringify(report, null, 2));
  if (!opt('--out')) rmSync(outDir, { recursive: true, force: true });
  process.exit(2);
}
const buildMs = Date.now() - t0;

const child = spawn(process.execPath, ['--enable-source-maps', path.join(here, 'runner.mjs'), outDir, String(seconds), projectDir], {
  cwd: outDir,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, NODE_ENV: 'production' },
});
let stdout = '';
let stderr = '';
child.stdout.on('data', (d) => (stdout += d));
child.stderr.on('data', (d) => (stderr += d));
const killTimer = setTimeout(() => child.kill('SIGKILL'), 120000);
const code = await new Promise((r) => child.on('close', r));
clearTimeout(killTimer);

const line = stdout.split('\n').find((l) => l.startsWith('SMOKE_RESULT '));
let report;
if (line) {
  report = JSON.parse(line.slice('SMOKE_RESULT '.length));
} else {
  report = { ok: false, stage: 'run', errors: [{ kind: 'runner crashed', message: `exit ${code}: ${stderr.slice(-2000)}` }] };
}
report.project = projectDir;
report.timing = { buildMs, runMs: Date.now() - t0 - buildMs };
if (!build.applied.includes('world-initializer.js')) report.notes = [...(report.notes ?? []), 'instrumentation hook missing: @iwsdk/core layout changed'];
if (flag('--strict') && report.hiddenPanels > 0) {
  report.ok = false;
  report.notes = [...(report.notes ?? []), '--strict: hidden panels count as failures'];
}
if (flag('--verbose')) {
  report.buildWarnings = build.warnings;
  report.stderr = stderr.slice(-4000);
} else {
  for (const e of report.errors ?? []) delete e.stack;
}
if (!flag('--keep') && !opt('--out')) rmSync(outDir, { recursive: true, force: true });
else report.outDir = outDir;

console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
