/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The preview's agent guidance source, generated from @iwsdk/core's guidance plus this package's overlay. Not
 * committed: build.mjs writes it and renders it with core's builder.
 *
 * - The overlay (agent-guidance/ here) is what only the preview has: AGENTS.md, CLAUDE.md, settings.json and the
 *   iwsdk-app-api skill.
 * - From core: the rules, the reviewer agent, the skills in SKILLS and the long API reference, said the way the
 *   preview runs (`npx @iwsdk/dev`, Node runtime, agent time, no editor): the edits below.
 *
 * Every edit must match the core text it edits, and the result must not name anything the preview leaves out, or
 * generation fails: a core wording change shows up as a build error, never as a silent no-op.
 */
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { RUNTIME_OPERATIONS } from '@iwsdk/cli/contract';
import { verifyRecipesText } from '../src/verify.js';

const RULES = ['ecs-api', 'assets-and-manifest', 'uikitml', 'scene-json'];
const SKILLS = [
  'iwsdk-agent-time',
  'iwsdk-grab',
  'iwsdk-ray',
  'iwsdk-physics',
  'iwsdk-ui',
];

/** An MCP tool name (`browser_screenshot`): the preview has commands (`page screenshot`), not tools. */
export const TOOL_NAME = new RegExp(
  `\\b(?:${RUNTIME_OPERATIONS.map((operation) => operation.mcpName).join('|')})\\b`,
  'u',
);

/** Names the preview's guidance must not contain (commands and modes it does not have). */
export const FORBIDDEN = [
  '@iwsdk/cli',
  '--ai-mode',
  'mcp stdio',
  'runtime recover',
  'pair-headset',
  'scene_screenshot',
  ' --raw',
  // Retired by v2: the session starts by itself, edits apply by themselves, exit 0 = ran (DESIGN §7).
  'dev up',
  'dev down',
  'dev restart',
  // The package name in `npx @iwsdk/dev status` is not the retired subcommand.
  /(?<!@iwsdk\/)dev status/u,
  'clock status',
  'browser reload',
  'npx @iwsdk/dev browser',
  'exit 2',
  'exit 3',
];

/**
 * `npx @iwsdk/cli` → `npx @iwsdk/dev`, everywhere (a text may not use every form). The preview prints one shape,
 * `{"ok":true,"data":<payload>}`, with or without --raw: `--raw` is dropped and a jq filter after it reads `.data`.
 */
function generic(text) {
  return text
    .replace(/ --raw(\s*(?:\\\n\s*)?\|\s*jq (?:-r )?)'\{/gu, "$1'.data | {")
    .replace(/ --raw(\s*(?:\\\n\s*)?\|\s*jq (?:-r )?)\./gu, '$1.data.')
    .replace(/ --raw\b/gu, '')
    .replaceAll('npx @iwsdk/cli@latest ', 'npx @iwsdk/dev ')
    .replaceAll('npx @iwsdk/cli ', 'npx @iwsdk/dev ')
    .replaceAll('`npx @iwsdk/cli`', '`npx @iwsdk/dev`')
    .replaceAll('dev up --ai-mode agent --runtime node --clock agent', 'dev up')
    .replaceAll(
      'a Node session started with `--clock agent`',
      'an IWSDK preview app (any command starts its session; always on agent time)',
    );
}

/** `browser` is `page` in the preview (the alias stays, the guidance teaches one name). Applied after the edits. */
function pageNotBrowser(text) {
  return text
    .replaceAll('npx @iwsdk/dev browser ', 'npx @iwsdk/dev page ')
    .replace(
      /\bbrowser (reload|screenshot|logs|interact|snapshot)\b/gu,
      'page $1',
    );
}

/** Replaces text that must be there. */
function edit(text, from, to, where) {
  if (!text.includes(from)) {
    throw new Error(
      `guidance: ${where} no longer contains ${JSON.stringify(from.slice(0, 80))}`,
    );
  }
  return text.replace(from, to);
}

/** Replaces from `start` up to (not including) `end` with `replacement`; both must be there. */
function cut(text, start, end, replacement, where) {
  const a = text.indexOf(start);
  const b = a < 0 ? -1 : text.indexOf(end, a);
  if (a < 0 || b < 0) {
    throw new Error(
      `guidance: ${where} no longer has the section ${JSON.stringify(start)} … ${JSON.stringify(end)}`,
    );
  }
  return text.slice(0, a) + replacement + text.slice(b);
}

/** Per-file edits after `generic`, keyed by the path under .claude/. */
const EDITS = {
  'rules/scene-json.md': (t, w) => {
    t = edit(
      t,
      'Format reference lives in\n`.claude/skills/iwsdk-compose-scene/references/scene-format.md`: the document\nboundary, content kinds, prefabs, patterns, light fields, authoring views. Read\nit for imports, prefabs, patterns, or a schema detail not covered by active\nguidance.',
      'Format reference: `.claude/skills/iwsdk-app-api/references/scene-json.md`\n(node fields, content types, transforms, every enum such as `framingRole`, and\nthe common components with their fields). Read it instead of package sources.',
      w,
    );
    t = cut(
      t,
      '## Imports stop at the authoring boundary',
      '## The player materialises',
      '## No imports\n\nThe application runtime rejects scene roots with `imports`: keep scene JSON flat\n(the preview has no scene editor or flatten command).\n\n',
      w,
    );
    return cut(
      t,
      '## Validation',
      'skill — it owns the intake, review and stop-rule procedure this file does not.',
      '## Validation\n\nThe preview has no scene editor renders. Edits apply by themselves: after editing\nscene JSON, run `npx @iwsdk/dev clock advance 1s --until error`, then\n`npx @iwsdk/dev scene runtime-hierarchy` / `npx @iwsdk/dev ecs find` and a screenshot: a\nscene that fails to load answers `clock_app_not_ready` with the errors.',
      w,
    ).replace(
      'skill — it owns the intake, review and stop-rule procedure this file does not.',
      '',
    );
  },
  'rules/uikitml.md': (t, w) => {
    t = edit(t, 'so `scene_screenshot` can', 'so an editor render can', w);
    t = edit(
      t,
      'nothing, reports no error, and still returns `valid: true` from\n`scene_render_file`; the only signal is its absence from\n`renderStats.visibleNodeIds`.',
      'nothing and reports no error.',
      w,
    );
    return edit(t, 'only `browser_screenshot`,', 'only `page screenshot`,', w);
  },
  'skills/iwsdk-agent-time/SKILL.md': (t, w) => {
    t = edit(
      t,
      ' The MCP tools\n(`npx @iwsdk/dev mcp stdio`) are `clock_status`, `clock_advance` and\n`clock_cancel`.',
      '',
      w,
    );
    t = cut(
      t,
      '## Agent time or real time',
      '## Start',
      '## Agent time only\n\nThe IWSDK preview runs every app in the Node runtime on agent time. Frame-time\nand performance work, hearing sound, the scene editor, HTML layout and headsets\nare not in the preview: say so instead of improvising them. A person can open\nthe app URL (`npx @iwsdk/dev status` → `.data.forPeople`) in their own browser to\nplay it in real time; that page is separate from your frozen session.\n\n',
      w,
    );
    t = cut(
      t,
      "Run every `npx @iwsdk/dev` command from the app's root",
      '## The loop',
      'Run every `npx @iwsdk/dev` command from the app\'s root (the `projectRoot` that\n`create` printed, absolute): `npx @iwsdk/dev …`, or pass\n`-C <projectRoot>`. Elsewhere it answers `no_app`.\n\n```bash\ncd <projectRoot>\nnpx @iwsdk/dev clock advance 3s --until "quiet for 500ms" | jq \'.data | {exit, frame: .stop.frame, image: .capture.files[0]}\'\n```\n\n- Nothing to start or stop. The first command that needs the app starts it,\n  frozen at the first ready frame (`session.event: "started"`); an unused\n  session stops itself 15 min after its last command. A page that does not\n  load answers `clock_app_not_ready` with the errors: fix the code and run the\n  same command again.\n- After you edit code, the next command first loads a fresh page with the new\n  code (`session.event: "reloaded"`) and re-enters XR if the old page was in\n  XR. Device poses and queued inputs are reset (`session.droppedInputs`).\n- Some scene setup runs over the frames after ready, so advance until loading is\n  quiet before you judge the first image.\n- Enter XR with `npx @iwsdk/dev xr enter`: it answers `presenting: true` at once.\n  Every other `xr` input needs that session first (`xr_not_presenting`\n  otherwise).\n- The Node runtime runs the app only: `ui render-preview` and the other scene\n  editor commands answer `not_in_preview`. To look at a panel, advance and\n  read `.capture.files[0]`, or `page screenshot`; `ui inspect` reads its\n  elements and text.\n\n',
      w,
    );
    t = edit(
      t,
      'restart with\n   `--runtime chromium`.',
      'a person runs `npm run dev`\n   and opens the address it prints. The preview has no commands for that page.',
      w,
    );
    t = edit(
      t,
      '`xr get-transform`, `clock status`.',
      '`xr get-transform`, `status`.',
      w,
    );
    t = edit(
      t,
      'Device state persists: a held button stays held (`clock status | jq .data.held`).',
      'Device state persists: a held button stays held.',
      w,
    );
    t = cut(
      t,
      '| exit | `stop.reason`',
      '- App errors',
      "| exit | `stop.reason`                                                      | next step                                                                                                                                                  |\n| ---- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |\n| 0    | `condition`, `duration`, `cancelled`, `wall_budget`, `navigation` | it ran: `stop.fired` says which condition held; `duration` with `--until` = it did NOT happen in time (read `stop.unmet` and look at the image); `wall_budget`: raise `--wall-budget` (default 120s) |\n| 1    | none                                                               | didn't run, or `condition_error`: read `error.code` and `error.next`                                                                                        |\n| 4    | `stalled`, `crashed`                                               | the app hung or crashed; a fresh page loaded, and `stop.stack` shows where it hung                                                                         |\n| 5    | any                                                                | the app threw: the summary names the error with file:line; `errors[0]` has the message, stack and frame                                                     |\n\n",
      w,
    );
    t = edit(
      t,
      "- App errors don't change the exit code unless you pass `--until error`.",
      '- Any uncaught app error during the advance makes it exit 5; `--until error`\n  also stops at the first one.',
      w,
    );
    t = edit(
      t,
      'pass its failure as `--until`, and exit 2 is the\n  pass:',
      'pass its failure as `--until`; `stop.reason`\n  `"duration"` is the pass:',
      w,
    );
    t = cut(
      t,
      '- **Retry:**',
      '- **The journal**',
      '- **Retry:** `page reload` loads a fresh page (same run, storage kept);\n  `stop` ends the run and the next command starts a new one. The same commands\n  give the same frames.\n- **After you edit code**, edits apply by themselves: the next command runs on a\n  fresh page with the new code (`page reload` for a fresh page anyway).\n- **"Sometimes" bugs:** `stop`, then `start --seed <n>` for several seeds, then\n  the same commands.\n',
      w,
    );
    t = edit(
      t,
      '- **The journal** (`clock status | jq -r .data.journal.file`) logs',
      '- **The journal** (`.iwsdk/runtime/clock/run-<n>/journal.log`) logs',
      w,
    );
    t = edit(
      t,
      '- `ecs pause|resume|step`, `browser filmstrip` and `browser profile` answer\n  `clock_owns_time`; run the `clock advance` the error names.',
      '- `ecs pause|resume|step` answer `clock_owns_time`; run the `clock advance` the\n  error names. For a frame sequence use `clock advance <length> --capture every:<N>`.',
      w,
    );
    t = t.replace(/\| `clock_needs_agent_time` .*\n/u, '');
    t = cut(
      t,
      '| `clock_busy`',
      '| `clock_owns_time`',
      '| `clock_busy` | another command is running: a command waits for it up to `--timeout` (an advance: `--wall-budget`) first; then `status`, or `clock cancel` (stops only an advance) |\n| `xr_not_presenting` | `xr enter`, then the same command (after an edit the reload re-enters XR by itself; `session.xr` says when it could not) |\n| `clock_app_not_ready` | the page did not load: fix the errors it lists, then run the same command again |\n| `condition_error` (exit 1) | the condition could not be evaluated: fix it (`clock --help-all`) |\n',
      w,
    );
    t = edit(
      t,
      '| read `stop.stack`, fix the code, then `browser reload`',
      '| read `stop.stack` and fix the code; the next command runs on a fresh page',
      w,
    );
    t = edit(
      t,
      'wait for `clock status` (the watchdog',
      'wait, then `status` (the watchdog',
      w,
    );
    t = t.replace(
      /\| `clock_runtime_lost` .*\n/u,
      '| `clock_runtime_lost` | run the command again (a fresh page), or `stop` for a new run |\n| `session_stopping` | the session was stopping (idle); the CLI retried once: run the same command again |\n',
    );
    return edit(
      t,
      'Stop with `npx @iwsdk/dev dev down` when the task is done.',
      '',
      w,
    );
  },
  'skills/iwsdk-ui/SKILL.md': (t, w) => {
    t = edit(
      t,
      " If no command-ready session exists, run `npx @iwsdk/dev dev up` once,\nwith the `--ai-mode` that AGENTS.md's session rule picks. Do not call `dev --help`, separately call `dev open`, restart a healthy\nsession,",
      ' Any command starts the app when it is not running and applies your edits\nfirst. Do not start or restart the session yourself,',
      w,
    );
    t = cut(
      t,
      '2. Render one isolated preview after the first complete layout:',
      '4. Find the panel entity',
      '2. Look at the panel in the running app: `npx @iwsdk/dev clock advance 1s` and read\n   `.capture.files[0]`, or `npx @iwsdk/dev browser screenshot --output-file artifacts/panel.png`\n   (the preview has no isolated `ui render-preview` or `scene render-file`).\n\n3. If spatial placement matters, point the headset at it first\n   (`npx @iwsdk/dev xr look-at …`, then `npx @iwsdk/dev clock advance 1f`) and screenshot again.\n\n',
      w,
    );
    t = edit(
      t,
      '`browser_screenshot` does not accept',
      '`page screenshot` does not accept',
      w,
    );
    return t.replaceAll('editor previews', 'previews');
  },
  'skills/iwsdk-physics/SKILL.md': (t, w) => {
    t = cut(
      t,
      'Use the documented CLI shape directly; do not call help to rediscover it:',
      'On agent time (`--clock agent`)',
      '',
      w,
    );
    t = edit(
      t,
      'On agent time (`--clock agent`) the `ecs pause|step|resume` calls answer\n`clock_owns_time`. Advance instead',
      'The preview is always on agent time (`ecs pause|step|resume` answer\n`clock_owns_time`). Advance',
      w,
    );
    return edit(
      t,
      'For a newly composed test fixture, run `scene render-file` on the authored hero\nview once and inspect at most that one image. After a valid, readable hero,\ndo not call `scene open`, `scene state`, or `scene screenshot`, and do not create\nalternate editor views. Save',
      'Save',
      w,
    );
  },
};

function filesUnder(root, relative = '') {
  const out = [];
  for (const entry of readdirSync(path.join(root, relative))) {
    const child = path.join(relative, entry);
    if (statSync(path.join(root, child)).isDirectory()) {
      out.push(...filesUnder(root, child));
    } else {
      out.push(child);
    }
  }
  return out;
}

/**
 * Writes the preview's guidance source into `outDir` (an `agent-guidance/` tree core's builder renders).
 * @param {{ coreGuidance: string, overlay: string, outDir: string }} dirs
 */
export function generatePreviewGuidance({ coreGuidance, overlay, outDir }) {
  rmSync(outDir, { recursive: true, force: true });
  const coreClaude = path.join(coreGuidance, 'claude', '.claude');
  const outClaude = path.join(outDir, 'claude', '.claude');
  const sources = [
    ...RULES.map((rule) => `rules/${rule}.md`),
    'agents/iwsdk-project-code-reviewer.md',
    ...SKILLS.flatMap((skill) => filesUnder(coreClaude, `skills/${skill}`)),
  ];
  for (const relative of sources) {
    let text = readFileSync(path.join(coreClaude, relative), 'utf8');
    if (/\.(md|yaml)$/u.test(relative)) {
      text = generic(text);
      text = pageNotBrowser(EDITS[relative]?.(text, relative) ?? text);
    }
    mkdirSync(path.dirname(path.join(outClaude, relative)), {
      recursive: true,
    });
    writeFileSync(path.join(outClaude, relative), text);
  }
  // The long API reference and the scene JSON reference of core's iwsdk-dev skill, under the preview's
  // hand-written iwsdk-app-api skill.
  for (const name of ['api-reference.md', 'scene-json.md']) {
    const reference = `skills/iwsdk-app-api/references/${name}`;
    mkdirSync(path.dirname(path.join(outClaude, reference)), {
      recursive: true,
    });
    writeFileSync(
      path.join(outClaude, reference),
      pageNotBrowser(
        generic(
          readFileSync(
            path.join(coreClaude, `skills/iwsdk-dev/references/${name}`),
            'utf8',
          ),
        ),
      ),
    );
  }
  cpSync(overlay, outDir, { recursive: true });
  // The Verify recipes: one source with `iwsdk help verify` (src/verify.js).
  const agents = path.join(outDir, 'common', 'AGENTS.md');
  writeFileSync(
    agents,
    edit(
      readFileSync(agents, 'utf8'),
      '<!-- iwsdk-help-verify -->',
      `\`\`\`text\n${verifyRecipesText()}\n\`\`\``,
      'common/AGENTS.md',
    ),
  );

  const leftovers = [];
  for (const relative of filesUnder(outDir)) {
    readFileSync(path.join(outDir, relative), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        const name =
          FORBIDDEN.find((word) =>
            typeof word === 'string' ? line.includes(word) : word.test(line),
          ) ?? line.match(TOOL_NAME)?.[0];
        if (name) {
          leftovers.push(`${relative}:${index + 1}: ${name}`);
        }
      });
  }
  if (leftovers.length) {
    throw new Error(
      `guidance: the preview's guidance names what it leaves out:\n${leftovers.join('\n')}`,
    );
  }
  return filesUnder(outDir);
}
