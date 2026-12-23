/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { GuidanceSourceError } from './agent-guidance.js';
import { parseArgv } from './argv.js';
import { isNodeAgentProfile, setCliIdentity } from './cli-profile.js';
import {
  createFailure,
  createSuccess,
  isCliExitOutput,
  isCliFailure,
  isCliRawOutput,
  writeJson,
} from './cli-results.js';
import type { CliCommandResult, CliIo, ResolvedCliIo } from './cli-types.js';
import {
  buildClockCommandHelp,
  buildClockHelp,
  buildClockHelpAll,
  CLOCK_COMMANDS,
} from './clock-help.js';
import {
  handleAdapterPrompt,
  handleAdapterPrune,
  handleAdapterStatus,
  handleAdapterSync,
} from './commands/adapter.js';
import { handleAgentsCheck, handleAgentsSync } from './commands/agents.js';
import { handleBrowserRun } from './commands/browser.js';
import { handleBundleReport } from './commands/bundle.js';
import { handleClockCommand } from './commands/clock.js';
import {
  handleDevDown,
  handleDevLogs,
  handleDevOpen,
  handleDevRestart,
  handleDevStatus,
  handleDevUp,
} from './commands/dev.js';
import { handleMcpInspect, handleMcpStdio } from './commands/mcp.js';
import {
  handleReferenceInspect,
  handleReferenceQuery,
  handleReferenceStatus,
  handleReferenceWarmup,
} from './commands/reference.js';
import { handleRuntimeOperation } from './commands/runtime.js';
import { handleStatus } from './commands/status.js';
import { UpgradeError, handleUpgrade } from './commands/upgrade.js';
import { handleScreenshotViews } from './commands/views.js';
import { booleanFlagSet } from './flags.js';
import {
  buildAgentsCommandHelp,
  buildBundleCommandHelp,
  buildUpgradeCommandHelp,
  buildBrowserRunHelp,
  buildDevCommandHelp,
  buildMcpInspectHelp,
  buildReferenceCommandHelp,
  buildRuntimeCommandHelp,
  buildRuntimeDomainHelp,
  usageLines,
} from './help.js';
import { runNodeAgent } from './node-agent.js';
import { RuntimeOwnerError } from './runtime-owner.js';
import {
  RuntimeCommandExecutionError,
  sendRuntimeCommand,
} from './runtime-transport.js';

export type { CliIo } from './cli-types.js';
export type { CliProfile } from './cli-profile.js';
export { RuntimeCommandExecutionError, sendRuntimeCommand };
export { parseArgv, collectOptionValues } from './argv.js';
export { findNearestIwsdkAppRoot } from './runtime-state.js';
export { DEV_UP_OPTIONS } from './help.js';
export { inProject, installWarningRule, progressAllowed } from './envelope.js';

/**
 * Commands after which the CLI exits as soon as its result is written instead of waiting for the event loop to
 * drain. `browser run` executes a workspace script in this process: timers or sockets the script leaves behind, and
 * the abandoned work of a script that timed out or lost its lease, would otherwise keep the CLI alive long after
 * it printed its answer (minutes for a pending `page.waitForTimeout`, forever for a `setInterval`).
 */
export function commandExitsWhenDone(argv: string[]): boolean {
  const [command, subcommand] = parseArgv(argv).positionals;
  return command === 'browser' && subcommand === 'run';
}

export async function runCli(argv: string[], io: CliIo = {}): Promise<number> {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const cwd = io.cwd ?? process.cwd();
  setCliIdentity({ bin: io.bin, profile: io.profile });
  // Schema booleans (`--muted`) take only true/false in the node-agent profile; 1.x keeps its parsing.
  const parsed = parseArgv(
    argv,
    io.profile === 'node-agent' ? booleanFlagSet() : undefined,
  );
  const [command, subcommand, argument] = parsed.positionals;
  const context: ResolvedCliIo = { stdout, stderr, cwd, notes: io.notes };
  // The node-agent profile has one answer shape (see writeAnswer): commands build their payload as for --raw.
  const oneShape = isNodeAgentProfile();
  if (oneShape) {
    parsed.options.raw ??= true;
  }
  const writeAnswer = (output: unknown): void => {
    if (oneShape) {
      // Every answer, success or failure, is one JSON document on stdout: {ok:true,data:<payload>} or
      // {ok:false,error}. --raw changes nothing.
      writeJson(
        stdout,
        isCliRawOutput(output) ? createSuccess(output.value) : output,
      );
    } else if (isCliRawOutput(output)) {
      writeJson(stdout, output.value);
    } else {
      writeJson(isCliFailure(output) ? stderr : stdout, output);
    }
  };

  try {
    let result: CliCommandResult;

    if (!command || command === 'help') {
      stdout.write(`${usageLines().join('\n')}\n`);
      return 0;
    }

    if (oneShape) {
      const handled = await runNodeAgent(argv, parsed, context);
      if (handled !== null) {
        return handled;
      }
    }

    // `iwsdk clock help [<command>]` is the same as `iwsdk clock [<command>] --help`.
    const clockHelpWord = command === 'clock' && subcommand === 'help';
    if (
      command === 'clock' &&
      (parsed.options.help || parsed.options.helpAll || clockHelpWord)
    ) {
      const target = clockHelpWord ? parsed.positionals[2] : subcommand;
      // Help for a command that doesn't exist (a removed one such as `replay`) fails like the command itself.
      if (
        target &&
        !parsed.options.helpAll &&
        !(CLOCK_COMMANDS as readonly string[]).includes(target)
      ) {
        stderr.write(`${buildClockCommandHelp(target).join('\n')}\n`);
        return 1;
      }
      stdout.write(
        `${(parsed.options.helpAll
          ? buildClockHelpAll()
          : target
            ? buildClockCommandHelp(target)
            : buildClockHelp()
        ).join('\n')}\n`,
      );
      return 0;
    }

    if (parsed.options.help) {
      if (command === 'dev') {
        stdout.write(`${buildDevCommandHelp(subcommand).join('\n')}\n`);
        return 0;
      }

      if (command === 'mcp' && subcommand === 'inspect') {
        stdout.write(`${buildMcpInspectHelp().join('\n')}\n`);
        return 0;
      }

      if (command === 'upgrade') {
        stdout.write(`${buildUpgradeCommandHelp().join('\n')}\n`);
        return 0;
      }

      if (command === 'agents') {
        stdout.write(`${buildAgentsCommandHelp().join('\n')}\n`);
        return 0;
      }

      if (command === 'bundle') {
        stdout.write(`${buildBundleCommandHelp().join('\n')}\n`);
        return 0;
      }

      if (command === 'reference') {
        stdout.write(`${buildReferenceCommandHelp(subcommand).join('\n')}\n`);
        return 0;
      }

      if (
        command === 'xr' ||
        command === 'browser' ||
        command === 'asset' ||
        command === 'scene' ||
        command === 'ui' ||
        command === 'ecs' ||
        command === 'runtime'
      ) {
        if (command === 'browser' && subcommand === 'run') {
          stdout.write(`${buildBrowserRunHelp().join('\n')}\n`);
          return 0;
        }
        stdout.write(
          `${(subcommand
            ? buildRuntimeCommandHelp(command, subcommand)
            : buildRuntimeDomainHelp(command)
          ).join('\n')}\n`,
        );
        return 0;
      }

      stdout.write(`${usageLines().join('\n')}\n`);
      return 0;
    }

    switch (command) {
      case 'status':
        result = await handleStatus(parsed.options, context);
        break;
      case 'dev':
        if (subcommand === 'up') {
          result = await handleDevUp(parsed.options, context);
        } else if (subcommand === 'down') {
          result = await handleDevDown(parsed.options, context);
        } else if (subcommand === 'restart') {
          result = await handleDevRestart(parsed.options, context);
        } else if (subcommand === 'logs') {
          result = await handleDevLogs(parsed.options, context);
        } else if (subcommand === 'open') {
          result = await handleDevOpen(parsed.options, context);
        } else if (subcommand === 'status') {
          result = await handleDevStatus(parsed.options, context);
        } else {
          throw new Error('Usage: iwsdk dev up|down|restart|logs|open|status');
        }
        break;
      case 'adapter':
        if (subcommand === 'sync') {
          result = await handleAdapterSync(parsed.options, context);
        } else if (subcommand === 'prune') {
          result = await handleAdapterPrune(parsed.options, context);
        } else if (subcommand === 'status') {
          result = await handleAdapterStatus(parsed.options, context);
        } else if (subcommand === 'prompt') {
          result = await handleAdapterPrompt(parsed.options, context);
        } else {
          throw new Error('Usage: iwsdk adapter sync|status|prune|prompt');
        }
        break;
      case 'upgrade':
        result = await handleUpgrade(parsed.options, context);
        break;
      case 'bundle':
        if (subcommand === 'report') {
          result = await handleBundleReport(parsed.options, context);
        } else {
          throw new Error(buildBundleCommandHelp().join('\n'));
        }
        break;
      case 'agents':
        if (subcommand === 'sync') {
          result = await handleAgentsSync(parsed.options, context);
        } else if (subcommand === 'check') {
          result = await handleAgentsCheck(parsed.options, context);
        } else {
          throw new Error(buildAgentsCommandHelp().join('\n'));
        }
        break;
      case 'reference':
        if (subcommand === 'status') {
          result = await handleReferenceStatus(parsed.options, context);
        } else if (subcommand === 'warmup') {
          result = await handleReferenceWarmup(parsed.options, context);
        } else if (subcommand === 'inspect') {
          result = await handleReferenceInspect(parsed.options, context);
        } else if (subcommand) {
          result = await handleReferenceQuery(
            subcommand,
            parsed.options,
            context,
            parsed.positionals.slice(2).join(' '),
          );
        } else {
          throw new Error(
            'Usage: iwsdk reference status|warmup|inspect|search|relationship|api|file|components|systems|dependents|examples',
          );
        }
        break;
      case 'clock':
        if (!subcommand) {
          stderr.write(`${buildClockHelp().join('\n')}\n`);
          return 1;
        }
        result = await handleClockCommand(
          subcommand,
          argv,
          parsed.options,
          parsed.positionals.slice(2),
          context,
        );
        break;
      case 'mcp':
        if (subcommand === 'stdio') {
          return handleMcpStdio(parsed.options, context).then(() => 0);
        }
        if (subcommand === 'inspect') {
          result = await handleMcpInspect(parsed.options, context);
          break;
        }
        throw new Error('Usage: iwsdk mcp stdio|inspect');
      case 'xr':
      case 'browser':
      case 'asset':
      case 'scene':
      case 'ui':
      case 'ecs':
      case 'runtime':
        if (command === 'browser' && subcommand === 'run') {
          result = await handleBrowserRun(argument, parsed.options, context);
          break;
        }
        if (
          command === 'browser' &&
          subcommand === 'screenshot' &&
          parsed.options.views !== undefined &&
          !parsed.options.help
        ) {
          result = await handleScreenshotViews(parsed.options, context);
          break;
        }
        if (!subcommand) {
          throw new Error(buildRuntimeDomainHelp(command).join('\n'));
        }
        result = await handleRuntimeOperation(
          command,
          subcommand,
          parsed.options,
          context,
        );
        break;
      default:
        throw new Error(`Unknown command: ${command}`);
    }

    if (typeof result === 'number') {
      return result;
    }
    if (isCliExitOutput(result)) {
      writeAnswer(result.output);
      return result.__exitCode;
    }
    if (result) {
      writeAnswer(result);
      return isCliFailure(result) ? 1 : 0;
    }
    return 0;
  } catch (error) {
    const failure =
      error instanceof RuntimeCommandExecutionError
        ? clockErrorCode(error.details)
          ? // Agent-time refusals (clock_busy, clock_owns_time, …) are the answer itself: their code, without the
            // session's browser state.
            createFailure(
              error.message,
              clockErrorCode(error.details)!,
              withoutBrowserState(error.details),
            )
          : createFailure(error.message, 'runtime_command_failed', {
              ...(error.details ?? {}),
              cause: error.issueCause,
              browser: error.browser ?? null,
            })
        : error instanceof RuntimeOwnerError
          ? createFailure(error.message, error.code, {
              owner: error.owner,
            })
          : error instanceof GuidanceSourceError
            ? createFailure(error.message, error.code)
            : error instanceof UpgradeError
              ? createFailure(error.message, error.code, error.details)
              : error instanceof Error && clockErrorCode(error)
                ? // An agent-time refusal raised outside a runtime command (a `browser run` lease): its code.
                  createFailure(error.message, clockErrorCode(error)!)
                : createFailure(
                    error instanceof Error ? error.message : String(error),
                  );
    // Set by `dev up` when the guidance refresh ran before startup threw.
    const agentGuidance = (error as { agentGuidance?: unknown } | null)
      ?.agentGuidance;
    if (agentGuidance) {
      failure.error.details = {
        ...((failure.error.details as Record<string, unknown>) ?? {}),
        agentGuidance,
      };
    }
    writeAnswer(failure);
    return 1;
  }
}

function withoutBrowserState(details: unknown): Record<string, unknown> {
  const { browser: _browser, ...rest } = (details ?? {}) as Record<
    string,
    unknown
  >;
  return rest;
}

/**
 * The code of a runtime command's error that is the answer itself: `clock_*` (CLI-HELP Part 2 "Errors") and
 * `press_ui_*` (xr press-ui: a miss, no XR session, …).
 */
function clockErrorCode(details: unknown): string | null {
  const code = (details as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' &&
    (code.startsWith('clock_') || code.startsWith('press_ui_'))
    ? code
    : null;
}
