/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** The preview's help, as written in cli-v2/CLI-HELP.md (rev 3), with this set's real values filled in. */
import { commandText } from '@iwsdk/cli/contract';
import { createLine, fullForm } from './invocation.js';
import { COMMON_ACTIONS, LISTED_OPERATIONS, cliDomain } from './surface.js';

export { verifyHelp } from './verify.js';

function firstRunLine() {
  return fullForm()
    ? createLine()
    : `${createLine()}     (the exact line is in the set's README)`;
}

export function topLevelHelp(version) {
  return `iwsdk ${version} (IWSDK preview: Node runtime, agent time)      needs Node 24

First time (not in an app yet):  ${firstRunLine()}
From the app directory:          npx @iwsdk/dev <command> [flags]    (or npx @iwsdk/dev -C <projectRoot> …)

Nothing to start or stop. The first command that needs the app starts it (5-20 s, once). After you edit code, the
next command applies it first: systems are replaced in the running app, any other edit loads a fresh page (and re-enters
XR if the old page was in XR). An unused app stops itself 15 min after its last command. The app is frozen between commands: clock advance moves time for what
you test; only the start and a reload run on their own, to the first ready frame, and say so.

Build
  create <dir>          new app: a neutral studio environment, installed, with AGENTS.md and skills
  check                 before you finish: leftovers, UI panel placement, type errors, front/left/right XR views
  build                 static files in dist/

Run and verify
  clock advance <len>   run app time, or until a condition:  clock advance 3s      (iwsdk clock --help)
  xr <action>           enter XR, aim, select, press UI, strike, grab with hands     (iwsdk xr --help)
  ecs <action>          find entities, read and set component values                 (iwsdk ecs --help)
  page <action>         screenshot, console logs, pointer/keyboard input             (iwsdk page --help)
  scene <action>        runtime hierarchy, transforms, render stats
  ui <action>           inspect panels, check their placement
  reference <op> <q>    the IWSDK API, offline:  reference search "trigger button"
  status                running?, the URL for a person, frame, XR, queued inputs, pending edits, idle-stop time

The loop
  write code -> npx @iwsdk/dev clock advance 3s          the summary says what happened; the last frame is its PNG
  XR:   npx @iwsdk/dev xr enter, then inputs, then clock advance to let them happen
  Done: npx @iwsdk/dev check                             data.clean, and three views to look at
  A person: npm run dev  (prints the URL; Ctrl-C stops)

Output: one JSON document on stdout, also with 2>&1 (progress goes to stderr only on a terminal or a separate stderr):
  {"ok":true,  "summary":"<one sentence>", "data":<the answer>, "session":{"run","page","frame",…}}
  {"ok":false, "summary":"…", "error":{"code","message","next","details"}}
"session.event" says when this command started the app, applied your edits ("updated" in place, or "reloaded" on a fresh page) or restarted it.
Exit 0 the command ran (the answer is in the JSON, including "condition did not hold" and check findings)
     1 the command failed (error.next has runnable commands)
     4 clock advance: the app stalled or crashed      5 clock advance: the app threw an error (summary: message, file:line)
A condition that did not hold, or an early stop, is exit 0: the summary says "did NOT happen within …" / "stopped early: …".

More: iwsdk help session · iwsdk help verify · iwsdk <command> --help · iwsdk --help-all
Optional: start (start now, other options), stop (stop now; a person's server needs --force).
Not in the preview: the scene editor, Chromium, headed sessions, MCP, headsets, APKs (each says what to do instead).`;
}

function operationsOf(domain) {
  return LISTED_OPERATIONS.filter(
    (operation) => operation.domain === cliDomain(domain),
  );
}

/** `common | more` for one domain (all of it when it has no tiers). */
function tiers(domain) {
  const all = operationsOf(domain).map((operation) => operation.action);
  const common = COMMON_ACTIONS[domain]?.filter((action) =>
    all.includes(action),
  );
  if (!common) {
    return all.join(' ');
  }
  return `${common.join(' ')} | ${all.filter((action) => !common.includes(action)).join(' ')}`;
}

/** Wraps a word list at ~104 columns, continuing under `indent`. */
function wrap(text, indent) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (lines.at(-1).length + word.length > 104) {
      lines.push('');
    }
    lines[lines.length - 1] += `${lines.at(-1) ? ' ' : ''}${word}`;
  }
  return lines.join(`\n${indent}`);
}

export function topLevelHelpAll(version) {
  const indent = ' '.repeat(10);
  return `${topLevelHelp(version)}

Every action
  xr      ${wrap(tiers('xr'), indent)}
  ecs     ${wrap(tiers('ecs'), indent)}
          (pause, resume, step: refused on agent time; use clock advance)
  scene   ${wrap(tiers('scene'), indent)}
  ui      ${wrap(tiers('ui'), indent)}
  page    ${wrap(tiers('page'), indent)}
  clock   advance cancel

Global flags
  -C, --cwd <dir>   run in that app directory
  --timeout <ms>    how long a runtime command may take, default 30000, including any wait for another terminal's
                    command (not a start). clock advance uses --wall-budget instead, for both
  --no-reload       run this command on the current page even if code changed (a flag only, no env setting)
  --input-json <j>  a runtime action's whole parameter object
  --raw             accepted, changes nothing

Retired forms (still run, with a note): dev up -> start (not needed) · dev down -> stop · dev status, dev logs,
clock status, runtime status -> status · dev restart -> stop, then start · browser <action> -> page <action>`;
}

export function sessionHelp() {
  return `How the app runs (one session per app directory)

A session is the app's dev server plus a headless page on agent time. It belongs to the app directory you run the
command in (or -C). Two terminals in the same app share it; two apps have two.

Starts by itself
  clock advance, xr, ecs, scene, ui, page (except page logs) and check start it when it isn't running. It boots the
  page to its first ready frame, then runs your command. The reply has
  "session": {"event":"started", "appUrl", "readyFrame", "startupImage", "idleStopAt"}.
  With "loadErrors" (also after a reload): the page is up, but the app threw while it loaded. Fix that first.
  status, page logs, clock cancel, stop, create, build and reference never start it.

Your code edits
  Before each command, the session compares the files the app loaded (src/, linked packages, public/, index.html,
  .env, tsconfig) with the disk. If any changed, it applies the edits first, then runs your command, once per
  command.
    - Only files that export nothing but systems changed (and "dev": {"hotSystems": true} is in iwsdk.config.json, as
      in new apps): those systems are replaced on the same page. Entities, components, physics, XR and queued inputs
      are kept: "session": {"event":"updated"}. If the new version fails to start, the previous one keeps running and
      the command does not run (app_update_failed): fix the file and run the same command again.
    - Anything else changed: a fresh page on the new code (boot to ready, same run, storage kept).
    - The old page was in XR: the new one re-enters XR with the same input mode. If that fails, the command still
      runs outside XR: "xr":"re-enter failed" with the errors (or "not re-entered" with the reason), and the next XR
      input answers xr_not_presenting. Device poses, held buttons and queued inputs are not kept. The reply lists them:
      "session": {"event":"reloaded", "because":["src/game.ts"], "xr":"re-entered",
                  "droppedInputs":["in-7 xr select"], "posesReset":true}
    - The new page fails to load: the command does not run (clock_app_not_ready, with the errors). Fix and run the
      same command again. While the page is broken, every command tries a fresh page.
    - iwsdk.config.json, vite.config.* (or a file it imports), .env files or package-lock.json changed: the server
      restarts (a new run, fresh storage): "event":"restarted". A broken config answers restart_failed until you change it again.
    - An advance already running finishes on the old code; the next command applies the edit.
  page reload: a fresh page on the current code (resets the scenario); never needed after an edit.
  --no-reload: run this one command on the current page anyway (status lists codeChanged). It is a flag only; there
  is no setting that turns edit pickup off.

Stops by itself
  15 min after the last command finished, if nobody's browser is on the app. status does not count as use.
  status and session.idleStopAt show when. The next command starts a new run, and its summary says so.
  start --foreground never stops by itself.

Time
  Only clock advance moves time for what you test. The start and a reload run to the first ready frame and report
  it. xr enter answers presenting:true (if it ever needs frames, it says how many). Inputs (select, press-ui,
  run-sequence, page interact) and the effects of ecs set-component happen in the next advanced frame. The same
  code, seed and commands give the same frames.

Every reply
  "session": {"run","page","frame"}. If "page" changed since your last command, the page was replaced (by your edit
  or by another terminal), and your XR setup may differ: read session.event, or run status.

Busy
  One command runs at a time. A command that arrives while another runs waits for it, up to its own limit
  (--timeout, default 30 s; for clock advance, its --wall-budget), and reports "session.waitedMs". After that it
  answers clock_busy.

Explicit control (none of it is needed in the common path)
  iwsdk status        running?, appUrl/forPeople, run/page/frame, xr, pendingInputs, the running advance,
                      codeChanged, idleStopAt, lastSession (how it ended), serverLog after a failure
  iwsdk start         start now, or with --seed / --size / --boot / --idle; --foreground for a person
  iwsdk stop          stop now (a running advance is cancelled at a frame boundary first); a session a person started
                      (npm run dev, plain vite) needs --force

State lives in <app>/.iwsdk/runtime/ (git-ignored): the session records, last-session.json, and each run's journal,
logs and captures.`;
}

export function createHelp() {
  return `Usage (not in an app yet):  ${createLine('<dir> [flags]')}
       (inside an app the bin is local: npx @iwsdk/dev create <dir> also works)

Scaffolds an IWSDK app in <dir>, installs it (about 5-60 s) and writes AGENTS.md, CLAUDE.md and the skills. Progress
goes to stderr only when stderr is not merged into stdout. data.projectRoot is absolute: run later commands from that folder as
\`npx @iwsdk/dev …\`.

  --title "<name>"          a small title panel with the name and an Enter XR button (yours to keep or delete)
  --template studio|starter studio (default) gives you a lit, empty scene. starter adds demo stations.
  --starter <id>            scaffold a Blocks starter, which sets the target
  --plan "<request>"         choose a Blocks starter from a request
                            Both Blocks flags are incompatible with --template studio.
  --target vr|ar|browser    default vr
  --language ts|js          default ts
  --locomotion | --no-locomotion, --grabbing | --no-grabbing, --physics | --no-physics
  --scene-understanding, --environment-raycast      (ar)
  --no-install              write the files only
  --force                   allow a non-empty <dir>

Next (data.next): read AGENTS.md, write code, then
  npx @iwsdk/dev clock advance 3s        (starts the app; nothing to start first)`;
}

export function checkHelp() {
  return `Usage: npx @iwsdk/dev check

The check before you finish, in one call. It starts the app if it isn't running and applies your edits once.
  placeholders  template leftovers: placeholder text, starter demo files, a scene with nothing of the app
  panels        every world-space UI panel, measured from the XR start view: text size, inside the front view,
                facing the player, not over the things you interact with (as ui placement)
  types         the app's typecheck script (tsc --noEmit), first 20 errors (60 s cap)
  views         artifacts/views/front.png, left.png, right.png
It changes the page: it enters XR if needed, takes the views, points the headset ahead again and leaves XR
presenting. data.changed says what it did (xrEntered, frames).
data.clean is true when nothing needs fixing. Exit 0 either way: the findings are the answer (1 only if the check
could not run). Then read the three images and compare them with the request (data.selfReview lists what to look
for). Fix, then check again.`;
}

export function buildHelp() {
  return `Usage: npx @iwsdk/dev build [--out-dir <dir>]

Runs vite build in the app: static files in dist/ that any web server can host (no emulator). A person opens
index.html over HTTPS (WebXR needs a secure context) or http://localhost. data.next has a local preview command.`;
}

export function statusHelp() {
  return `Usage: npx @iwsdk/dev status

Never starts anything, and does not count as use (no effect on the idle stop). data:
  running, projectRoot
  appUrl, appUrls, forPeople      the URL for a person (HTTPS, self-signed: accept the warning once)
  run, page, frame, timeMs, ready
  xr {presenting, inputMode}, pendingInputs, advance (the running one, or null)
  codeChanged       files edited since the page loaded (the next command applies them)
  idleStopAt        when it stops itself (null: foreground or plain vite)
  startedBy         agent | foreground | vite
  lastSession       how the last session ended: idle | stopped | crashed, when, run, port
  serverLog         path, plus the last 20 lines after a failure
(clock status and dev status still work and answer the same.)`;
}

export function startHelp() {
  return `Usage: npx @iwsdk/dev start [--foreground] [--seed <n>] [--size <W>x<H>] [--boot ready|none] [--idle <dur>|never]
                       [--timeout <ms>]

Optional. Any command that needs the app starts it with the defaults. Use start to start now, with other options,
or to play it yourself.

  --foreground       for a person: runs in this terminal, prints the URL and the server output; Ctrl-C stops it;
                     no idle stop. If a session is already running, prints its URL and when it stops, and exits 0.
                     \`npm run dev\` runs this.
  --seed <n>         the run's random seed (default 1)
  --size <W>x<H>     screenshot and canvas size (default 800x800)
  --boot ready|none  boot to the first ready frame (default), or freeze before the page's scripts run
  --idle <dur>|never stop after this long without a command (default 15m)
  --timeout <ms>     start budget (default 180000)

Already running with the same options: "session":{"event":"attached"}. With other options: session_options_differ
(stop first). Accepted and ignored: --no-open, --headless, --runtime node, --clock agent, --ai-mode agent.
data.forPeople: the URL to open in your own browser. That page runs in real time with normal hot reload; the
agent's frozen page is separate.`;
}

export function stopHelp() {
  return `Usage: npx @iwsdk/dev stop [--force]

Stops this app's session now. A session a person started (npm run dev / start --foreground, or plain vite) is not
stopped without --force: session_not_yours names who started it. A running clock advance is cancelled at a frame boundary first, and its report ends
"cancelled". It is ok when nothing runs (data.wasRunning:false). You don't need it when you are done: an unused
session stops itself after 15 min. Use it to free the port.`;
}

const XR_HELP = `Usage: npx @iwsdk/dev xr <action> [flags]        (starts the app if it isn't running; applies your edits first)

  enter            enter XR (answers presenting:true)
  exit             end the XR session
  look-at          point the headset or a controller at something: --device controller-right --target "Play Button"
  select           pull the trigger once (it happens in the next advanced frame)
  press-ui         aim the controller ray at a UI element and select it: --panel <name|node id> --selector '#play'
                   (the hit, or press_ui_missed with what the ray is on, is in the next advance's data.inputs)
  run-sequence     hand/controller steps (reach, grasp, move, release): the iwsdk-grab skill
  animate-to       move a device over time, e.g. a strike: --device controller-right --position 0,1,-0.45 --duration 0.2
  set-transform    place a device: --device controller-right --position 0.2,1.2,-0.4
  get-transform    a device's pose (default headset; --device player for the rig)
  list-targets     names the xr commands understand
  set-input-mode   --mode controller|hand
  set-gamepad-state  buttons and axes of a controller

More actions: npx @iwsdk/dev xr --help-all. The flags of one action: npx @iwsdk/dev xr <action> --help.
Inputs need a presenting session: on a page outside XR they answer xr_not_presenting (run xr enter). Verify a grab
with a real grab (run-sequence), not by writing the transform with ecs set-component.  Recipes: iwsdk help verify.`;

const PAGE_HELP = `Usage: npx @iwsdk/dev page <action> [flags]       (the app page in the Node runtime; there is no browser window)

  screenshot   the last drawn frame: writes a PNG, answers data.screenshotPath (--output-file <png>);
               --views front,left,right[,down,up,back] enters XR if needed and writes artifacts/views/<view>.png
  logs         the console of the current page (--count 50, --level error,warn). Does not start the app; with no
               session it answers [] and names the last run's logs files
  interact     pointer and keyboard input on the flat page (it happens in the next advanced frame)
  reload       a fresh page on the current code (resets the scenario; re-enters XR if it was in XR).
               Not needed after edits: they are applied by the next command.
More: snapshot (page elements; no layout boxes on Node): npx @iwsdk/dev page --help-all
\`browser\` is accepted for \`page\` (the older name).`;

/** `iwsdk <domain> --help` (the common actions) or `--help-all` (every action). */
export function domainHelp(domain, all = false) {
  if (!all && domain === 'xr') {
    return XR_HELP;
  }
  if (!all && domain === 'page') {
    return PAGE_HELP;
  }
  const common = all ? null : COMMON_ACTIONS[domain];
  const shown = operationsOf(domain).filter(
    (operation) => !common || common.includes(operation.action),
  );
  const lines = [
    `Usage: npx @iwsdk/dev ${domain} <action> [flags]        (starts the app if it isn't running; applies your edits first)`,
    '',
    ...shown.map(
      (operation) =>
        `  ${operation.action.padEnd(18)} ${commandText(operation.description).split(/(?<=\.)\s/u)[0]}`,
    ),
    '',
    ...(common ? [`More actions: npx @iwsdk/dev ${domain} --help-all.`] : []),
    `The flags of one action: npx @iwsdk/dev ${domain} <action> --help (or --input-json '<object>').`,
  ];
  if (domain === 'ecs') {
    lines.push(
      'ecs find --name-pattern <regex> gives the entityIndex that query, set-component and ui inspect take.',
      'pause, resume, step: refused on agent time; use clock advance.',
      'ecs check-reload rebuilds each system and reports lost state and missing cleanup.',
      'ecs check-reload --static reads src/ for private state and missing cleanup, without starting the app (hints only).',
    );
  }
  if (domain === 'page') {
    lines.push('`browser` is accepted for `page` (the older name).');
  }
  return lines.join('\n');
}

export function referenceHelp() {
  return `Usage: npx @iwsdk/dev reference <op> [query] [--input-json <json>]

The IWSDK API from the app's own @iwsdk/reference (offline, matches the installed version):
  search "<words>"      keyword search: identifiers plus a few words, e.g. search "trigger button gamepad"
  api <Name>            one API: api World, api createSystem, api AudioUtils
  components            every ECS component with its fields
  systems               every built-in system
  examples <Name>       usage examples: examples createTransformEntity
  file <path>           a source file of the SDK
The iwsdk-app-api skill has the patterns most apps need on one page.`;
}

export function agentsHelp() {
  return `Usage: npx @iwsdk/dev agents sync [--force] | agents check

Writes (sync) or compares (check) AGENTS.md, CLAUDE.md, the skills and rules of this preview. Edited files are left
alone unless --force.`;
}
