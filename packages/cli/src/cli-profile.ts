/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Who is running this CLI: the command a hint should tell an agent to type (`bin`) and which sessions it can start
 * (`profile`). `runCli(argv, { bin, profile })` sets them for the call; a front end that runs only the Node runtime on
 * agent time (the `@iwsdk/dev` preview) passes `{ bin: 'npx @iwsdk/dev', profile: 'node-agent' }`, and the hints and help
 * then name only what it offers (no Chromium, MCP or headset lines).
 */
export type CliProfile = 'full' | 'node-agent';

/** The environment variable `dev up` passes the profile to the dev server in, for the server's own hints. */
export const CLI_PROFILE_ENV = 'IWSDK_CLI_PROFILE';

const DEFAULT_BIN = 'npx @iwsdk/cli';

let current: { bin: string; profile: CliProfile } = {
  bin: DEFAULT_BIN,
  profile: 'full',
};

export function setCliIdentity(identity: {
  bin?: string;
  profile?: CliProfile;
}): void {
  current = {
    bin: identity.bin ?? DEFAULT_BIN,
    profile: identity.profile ?? 'full',
  };
}

/** The command an agent types to run this CLI (`npx @iwsdk/cli`, or the front end's own). */
export function cliBin(): string {
  return current.bin;
}

export function cliProfile(): CliProfile {
  return current.profile;
}

/** Only the Node runtime on agent time: no Chromium, MCP, headsets or editor. */
export function isNodeAgentProfile(): boolean {
  return current.profile === 'node-agent';
}

/** How to start an agent-time session, as a hint says it. */
export function agentDevUpCommand(): string {
  return isNodeAgentProfile()
    ? 'iwsdk dev up'
    : 'iwsdk dev up --ai-mode agent --runtime node --clock agent';
}
