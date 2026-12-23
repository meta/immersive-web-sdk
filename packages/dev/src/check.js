/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdk check` (DESIGN §3.1): the check before finishing, in one call. One session sync (the first runtime step),
 * then every step on that page with `--no-reload`: template placeholders, the UI panel placement of the running app
 * (`ui placement` in @iwsdk/core), the app's typecheck script, and the front/left/right XR views. Findings are the
 * answer (exit 0); exit 1 only when the check could not run.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { onceDone } from './child.js';

const STUDIO = path.join(
  path.dirname(
    createRequire(import.meta.url).resolve('@iwsdk/create/package.json'),
  ),
  'dist',
  'template',
  'studio',
);

/** @iwsdk/create's studio template manifest: its environment nodes, placeholders and what it leaves out. */
function studioManifest() {
  return JSON.parse(readFileSync(path.join(STUDIO, 'template.json'), 'utf8'));
}

export const SELF_REVIEW = [
  'Read artifacts/views/front.png, left.png and right.png and compare each with the request: everything asked for is there and readable; sizes believable at 1-3 m (a table is ~0.75 m high, a ball ~0.2 m); nothing floating, clipped or inside something; the environment fits the theme (sky, ground, lighting); no clutter or leftover template content.',
  'Press each control once and look: xr press-ui (or xr select) on every button, toggle and slider, clock advance 1s, then a screenshot or ui inspect. A toggle must change state (read it before and after with ecs query or ui inspect), and the panel must show it.',
  'Labels follow the state: every status or button text changes when the state does (Start -> Playing, Swirling -> Settled, Pause -> Resume). Read it in a screenshot or ui inspect after each state change.',
  'Selection lands on the intended object: after xr look-at and xr select, ecs query shows Hovered/Pressed on the object you aimed at, not a neighbour or a panel in front of it.',
  'UI panels: readable (text at least 1.4° tall: panel scale about 0.1 x distance in m, body text 28 px or more, headings 36 px or more), inside the front view, facing the player, and beside the play area, not over it (panelWarnings lists what was measured).',
  'Fix what is off, then run npx @iwsdk/dev check again.',
];

function sceneNodes(root) {
  try {
    return (
      JSON.parse(
        readFileSync(
          path.join(root, 'public', 'scenes', 'main.iwsdk.scene.json'),
          'utf8',
        ),
      ).nodes ?? []
    );
  } catch {
    return null;
  }
}

/** Whether src/index registers a system of the app's own (not one the template ships). */
function registersSystems(root, templateSystems) {
  for (const name of ['index.ts', 'index.js']) {
    const file = path.join(root, 'src', name);
    if (existsSync(file)) {
      const code = readFileSync(file, 'utf8').replace(/\/\/.*$/gmu, '');
      return [...code.matchAll(/registerSystem\((\w+)/gu)].some(
        ([, system]) => !templateSystems.includes(system),
      );
    }
  }
  return true;
}

/** The title panel's markup with its title text taken out, to compare with the template's. */
const withoutTitle = (text) =>
  text.replace(/(<div class="heading">)[^<]*(<\/div>)/u, '$1$2').trim();

/** Whether public/ui/title.uikitml is still the template's title-only panel (only its title text differs). */
function isTitleOnly(root) {
  const file = path.join(root, 'public', 'ui', 'title.uikitml');
  const template = path.join(
    STUDIO,
    'title',
    'files',
    'public',
    'ui',
    'title.uikitml',
  );
  return (
    existsSync(file) &&
    existsSync(template) &&
    withoutTitle(readFileSync(file, 'utf8')) ===
      withoutTitle(readFileSync(template, 'utf8'))
  );
}

export function findPlaceholders(root) {
  const manifest = studioManifest();
  const found = [];
  const nodes = sceneNodes(root);
  for (const node of nodes ?? []) {
    if (manifest.placeholderNodes.includes(node.id)) {
      found.push({
        what: `The template's ${node.id} is still in the scene`,
        where: `public/scenes/main.iwsdk.scene.json (node "${node.id}")`,
        fix: "Replace it with your app's UI, or delete the node, its asset entry and its panel system.",
      });
    }
  }
  const uiDir = path.join(root, 'public', 'ui');
  if (existsSync(uiDir)) {
    for (const file of readdirSync(uiDir)) {
      if (!file.endsWith('.uikitml')) {
        continue;
      }
      const text = readFileSync(path.join(uiDir, file), 'utf8');
      const hit = manifest.placeholderText.find((marker) =>
        text.includes(marker),
      );
      if (hit) {
        found.push({
          what: `Placeholder text "${hit}"`,
          where: `public/ui/${file}`,
          fix: "Write your app's own text, or delete the panel.",
        });
      }
    }
  }
  // The starter's demo content is what the studio template leaves out.
  for (const entry of manifest.omit) {
    const relative = [entry, `${entry}.ts`, `${entry}.js`].find((candidate) =>
      existsSync(path.join(root, candidate)),
    );
    if (relative) {
      found.push({
        what: 'Starter demo content',
        where: relative,
        fix: 'Delete it with its scene nodes, asset entries, components and systems unless the app uses it.',
      });
    }
  }
  const templateNodes = [
    ...manifest.environmentNodes,
    ...manifest.placeholderNodes,
    manifest.titleNode,
  ];
  const hasContent =
    !nodes ||
    !nodes.every((node) => templateNodes.includes(node.id)) ||
    registersSystems(root, manifest.starterSystems);
  if (!hasContent) {
    found.push({
      what: 'Nothing of the app yet: the scene holds only the template environment and src/index registers no systems',
      where: 'public/scenes/main.iwsdk.scene.json, src/index',
      fix: 'Build the app (place content in the scene JSON or create it in a system).',
    });
  } else if (
    nodes?.some((node) => node.id === manifest.titleNode) &&
    isTitleOnly(root)
  ) {
    found.push({
      what: `A leftover: the create --title panel (scene node "${manifest.titleNode}") still shows only the title and an Enter XR button, now that the app has its own content`,
      where: `public/ui/title.uikitml, public/scenes/main.iwsdk.scene.json (node "${manifest.titleNode}")`,
      fix: "Delete it (the node, its asset entry, src/title-panel and its registerSystem line), or adapt it into the app's own panel (its controls, score or instructions).",
    });
  }
  return found;
}

/** Runs the app's typecheck script (60 s cap): its first 20 `error TS` lines. */
export async function runTypecheck(root, { timeoutMs = 60_000 } = {}) {
  let script;
  try {
    script = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
      .scripts?.typecheck;
  } catch {}
  if (typeof script !== 'string') {
    return {
      ran: false,
      total: 0,
      errors: [],
      note: 'No typecheck script in package.json.',
    };
  }
  const output = await new Promise((resolve) => {
    const child = spawn(script, {
      cwd: root,
      shell: true,
      env: {
        ...process.env,
        PATH: `${path.join(root, 'node_modules', '.bin')}${path.delimiter}${process.env.PATH ?? ''}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
    let text = '';
    const keep = (chunk) => {
      text = (text + chunk.toString()).slice(-262_144);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
      resolve({ code: null, text, timedOut: true });
    }, timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      resolve({ code: null, text: error.message });
    });
    onceDone(child, (code) => {
      clearTimeout(timer);
      resolve({ code, text });
    });
  });
  const all = output.text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /error TS\d+/u.test(line));
  return {
    ran: true,
    script,
    ok: output.code === 0,
    total: all.length,
    errors: all.slice(0, 20),
    ...(output.timedOut
      ? { note: `Stopped after ${timeoutMs / 1000} s (the 60 s cap).` }
      : {}),
    ...(output.code !== 0 && all.length === 0 && !output.timedOut
      ? { output: output.text.trim().split('\n').slice(-20) }
      : {}),
  };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * The whole check. `run(argv)` runs one preview runtime command and resolves `{ code, answer }` (the parsed
 * envelope); the first call syncs the session, the rest pass `--no-reload`. Resolves `{ code, answer }` too.
 */
/**
 * A first step that failed (the app did not start: runtime_unavailable, start_failed, ...) is check's answer; its
 * "run the same command again" line names `check`, the command the agent ran, not the step.
 */
function againIsCheck(step) {
  const next = step.answer?.error?.next;
  if (!Array.isArray(next)) {
    return step;
  }
  const error = {
    ...step.answer.error,
    next: next.map((line) =>
      typeof line === 'string'
        ? line.replace(/ ui placement$/u, ' check')
        : line,
    ),
  };
  const summary =
    typeof step.answer.summary === 'string'
      ? step.answer.summary.replace(/ ui placement$/u, ' check')
      : step.answer.summary;
  return { ...step, answer: { ...step.answer, summary, error } };
}

export async function runCheck(root, run, typecheck = runTypecheck) {
  // The first runtime step starts the app if needed and applies the edits: once, for the whole check.
  const first = await run(['ui', 'placement']);
  if (!first.answer?.ok) {
    return againIsCheck(first);
  }
  let session = first.answer.session;
  const startFrame = session?.frame;
  const step = async (argv) => {
    const { answer } = await run([...argv, '--no-reload']);
    if (answer?.session) {
      session = { ...session, ...answer.session };
    }
    return answer;
  };
  let placement = first.answer;
  if (!placement.data?.panels?.length) {
    // Panels lay out a few frames after the page loads.
    await step(['clock', 'advance', '1s']);
    const again = await step(['ui', 'placement']);
    placement = again?.ok ? again : placement;
  }
  const types = await typecheck(root);
  // Enters XR if needed and gives the headset its pose back (@iwsdk/cli views).
  const views = await step([
    'page',
    'screenshot',
    '--views',
    'front,left,right',
  ]);
  const placeholders = findPlaceholders(root);
  const panelWarnings = placement.data?.warnings ?? [];
  const clean =
    placeholders.length === 0 &&
    panelWarnings.length === 0 &&
    types.errors.length === 0 &&
    views?.ok === true;
  const counts = [
    placeholders.length && plural(placeholders.length, 'placeholder'),
    panelWarnings.length && plural(panelWarnings.length, 'panel warning'),
    types.total && plural(types.total, 'type error'),
    !views?.ok && 'no views',
  ].filter(Boolean);
  const viewFiles = views?.ok ? views.data.views.map((view) => view.file) : [];
  return {
    code: 0,
    answer: {
      ok: true,
      summary: `check: ${clean ? 'clean' : counts.join(', ')}.${viewFiles.length ? ` Views: ${viewFiles.join(', ')}.` : ''} Read the views, then data.selfReview.`,
      data: {
        projectRoot: root,
        clean,
        placeholders,
        panelWarnings,
        panels: (placement.data?.panels ?? []).map((panel) => ({
          name: panel.name,
          nodeId: panel.nodeId,
          distance: panel.distance,
          smallestTextDeg: panel.smallestText?.deg ?? null,
          frontView: panel.frontView,
          offAxisDeg: panel.offAxisDeg,
          ...(panel.overflow?.length ? { overflow: panel.overflow } : {}),
        })),
        ...(placement.data?.note ? { panelNote: placement.data.note } : {}),
        types,
        views: views?.ok
          ? views.data.views
          : { error: views?.error ?? { message: 'no answer' } },
        changed: {
          xrEntered: views?.data?.enteredXr === true,
          frames:
            typeof session?.frame === 'number' && typeof startFrame === 'number'
              ? session.frame - startFrame
              : null,
          headset: views?.ok ? 'restored' : 'unchanged',
          leftPresenting: views?.ok === true,
        },
        selfReview: SELF_REVIEW,
      },
      ...(session ? { session } : {}),
    },
  };
}
