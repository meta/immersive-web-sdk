/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export type CliOptionValue = string | boolean;
export type CliOptions = Record<string, CliOptionValue>;

export type CliSuccess<T = unknown> = { ok: true; data: T };
export type CliRawOutput = { __raw: true; value: unknown };
export type CliFailure = {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

/** Output written as usual, then the CLI exits with `exitCode` (clock advance, agent-time dev up). */
export type CliExitOutput = {
  __exitCode: number;
  output: CliSuccess<unknown> | CliRawOutput | CliFailure;
};

export type CliCommandResult =
  | CliSuccess<unknown>
  | CliFailure
  | CliRawOutput
  | CliExitOutput
  | number
  | null
  | undefined;

export interface ParsedArgv {
  positionals: string[];
  options: CliOptions;
}

export interface CliIo {
  stdout?: NodeJS.WritableStream;
  stderr?: NodeJS.WritableStream;
  cwd?: string;
  /** The command hints tell an agent to type (default `npx @iwsdk/cli`). */
  bin?: string;
  /** `node-agent`: a front end that runs only the Node runtime on agent time (hints and help say only that). */
  profile?: 'full' | 'node-agent';
  /** node-agent: the front end's notes (retired forms, ignored flags), added to the answer's `notes`. */
  notes?: string[];
}

export interface ResolvedCliIo {
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  cwd: string;
  notes?: string[];
}
