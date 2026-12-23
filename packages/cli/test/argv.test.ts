/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, test } from 'vitest';
import {
  collectOptionValues,
  parseArgv,
  parseOptionalPositiveIntegerOption,
} from '../src/argv.js';

describe('CLI argument parsing', () => {
  test('parses dev session values and positive/negative boolean flags', () => {
    expect(
      parseArgv([
        'dev',
        'up',
        '--ai-mode',
        'agent',
        '--headless',
        '--no-open',
        '--screenshot-width',
        '1280',
        '--screenshot-height',
        '720',
      ]),
    ).toEqual({
      positionals: ['dev', 'up'],
      options: {
        aiMode: 'agent',
        headless: true,
        open: false,
        screenshotHeight: '720',
        screenshotWidth: '1280',
      },
    });
  });

  test('requires strict positive integer option values', () => {
    expect(parseOptionalPositiveIntegerOption('800', '--width')).toBe(800);
    expect(parseOptionalPositiveIntegerOption(undefined, '--width')).toBe(
      undefined,
    );
    expect(() => parseOptionalPositiveIntegerOption(true, '--width')).toThrow(
      '--width requires a positive integer value',
    );
    expect(() => parseOptionalPositiveIntegerOption('20px', '--width')).toThrow(
      '--width must be a positive integer',
    );
    expect(() => parseOptionalPositiveIntegerOption('0', '--width')).toThrow(
      '--width must be a positive integer',
    );
  });

  test('collects every value of a repeated flag, verbatim', () => {
    const argv = [
      'clock',
      'advance',
      '2s',
      '--until',
      "enters Grabbed on 'mug'",
      '--until',
      'js $obj("lamp").intensity > 0 && $world.x # not a comment',
      '--trace',
      'Object3D.worldPosition[1] on "ball"',
      '--until',
      'error',
      '--raw',
    ];
    expect(collectOptionValues(argv, 'until')).toEqual([
      "enters Grabbed on 'mug'",
      'js $obj("lamp").intensity > 0 && $world.x # not a comment',
      'error',
    ]);
    expect(collectOptionValues(argv, 'trace')).toEqual([
      'Object3D.worldPosition[1] on "ball"',
    ]);
    expect(collectOptionValues(argv, 'raw')).toEqual([true]);
    expect(collectOptionValues(argv, 'capture')).toEqual([]);
    // parseArgv keeps the last value, as before.
    expect(parseArgv(argv)).toEqual({
      positionals: ['clock', 'advance', '2s'],
      options: {
        until: 'error',
        trace: 'Object3D.worldPosition[1] on "ball"',
        raw: true,
      },
    });
  });

  test('takes a negative number as a value, not a flag', () => {
    expect(
      parseArgv(['clock', 'replay', 'journal.sh', '--upto', '-1', '--raw']),
    ).toEqual({
      positionals: ['clock', 'replay', 'journal.sh'],
      options: { upto: '-1', raw: true },
    });
    expect(collectOptionValues(['--wall-budget', '30s'], 'wallBudget')).toEqual(
      ['30s'],
    );
  });
});

describe('argv v2 (DESIGN §3.5)', () => {
  test('--flag=value, --no-flag and booleans that never swallow a positional', () => {
    expect(
      parseArgv(['clock', 'advance', '--until=xr presenting', '2s']),
    ).toEqual({
      positionals: ['clock', 'advance', '2s'],
      options: { until: 'xr presenting' },
    });
    expect(parseArgv(['xr', 'select', '--no-reload']).options).toEqual({
      reload: false,
    });
    const booleans = new Set(['raw', 'muted']);
    expect(parseArgv(['--raw', '2s'], booleans)).toEqual({
      positionals: ['2s'],
      options: { raw: true },
    });
    expect(parseArgv(['--muted', 'false', 'x'], booleans)).toEqual({
      positionals: ['x'],
      options: { muted: false },
    });
    expect(parseArgv(['--count', '-1']).options).toEqual({ count: '-1' });
    expect(collectOptionValues(['--until=a', '--until', 'b'], 'until')).toEqual(
      ['a', 'b'],
    );
  });
});
