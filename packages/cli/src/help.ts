/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isNodeAgentProfile } from './cli-profile.js';
import { REFERENCE_POSITIONAL_FIELDS } from './commands/reference.js';
import {
  getRuntimeOperationByCliPath,
  RUNTIME_OPERATIONS,
  type JsonSchema,
} from './runtime-contract.js';

function describeSchemaType(schema: JsonSchema): string {
  if (schema.enum?.length) {
    return 'enum';
  }
  if (schema.type) {
    return schema.type;
  }
  const union = schema.oneOf ?? schema.anyOf;
  if (union?.length) {
    return union.map((entry) => describeSchemaType(entry)).join(' | ');
  }
  return 'value';
}

function formatSchemaPropertyLines(
  propertyPath: string,
  schema: JsonSchema,
  required: boolean,
  indent = 2,
): string[] {
  const prefix = ' '.repeat(indent);
  const lines = [
    `${prefix}${propertyPath}${required ? ' (required)' : ''} [${describeSchemaType(schema)}]${
      schema.description ? ` - ${schema.description}` : ''
    }`,
  ];

  if (schema.enum?.length) {
    lines.push(`${prefix}  values: ${schema.enum.join(', ')}`);
  }

  if (schema.properties) {
    const nestedRequired = new Set(schema.required ?? []);
    for (const [name, nestedSchema] of Object.entries(schema.properties)) {
      lines.push(
        ...formatSchemaPropertyLines(
          `${propertyPath}.${name}`,
          nestedSchema,
          nestedRequired.has(name),
          indent + 2,
        ),
      );
    }
  }

  if (schema.items?.properties) {
    const itemRequired = new Set(schema.items.required ?? []);
    for (const [name, itemSchema] of Object.entries(schema.items.properties)) {
      lines.push(
        ...formatSchemaPropertyLines(
          `${propertyPath}[].${name}`,
          itemSchema,
          itemRequired.has(name),
          indent + 2,
        ),
      );
    }
  }

  if (schema.items?.enum?.length) {
    lines.push(`${prefix}  item values: ${schema.items.enum.join(', ')}`);
  }

  return lines;
}

// Where the schema alone would make an empty or placeholder example.
const RUNTIME_HELP_EXAMPLES: Record<string, unknown> = {
  xr_run_sequence: {
    device: 'hand-right',
    steps: [{ label: 'press', target: 'counter-button', press: {} }],
  },
  xr_set_hand_pose: { device: 'hand-right', poseId: 'point' },
  xr_press_ui: { panel: 'Welcome Panel', selector: '#xr-button' },
  xr_get_transform: { device: 'controller-right' },
  browser_filmstrip: { count: 6, every: 5 },
  xr_animate_to: {
    device: 'controller-right',
    position: { x: 0.1, y: 1.5, z: -0.9 },
    duration: 0.2,
  },
};

function schemaExample(schema: JsonSchema): unknown {
  if (schema.enum?.length) {
    return schema.enum[0];
  }
  if (schema.oneOf?.length) {
    return schemaExample(schema.oneOf[0]);
  }
  if (schema.type === 'array') {
    return [schemaExample(schema.items ?? { type: 'string' })];
  }
  if (schema.type === 'object' || schema.properties) {
    return Object.fromEntries(
      (schema.required ?? []).map((name) => [
        name,
        schemaExample(schema.properties?.[name] ?? { type: 'string' }),
      ]),
    );
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    return schema.minimum ?? 1;
  }
  if (schema.type === 'boolean') {
    return true;
  }
  if (schema.type === 'null') {
    return null;
  }
  return '<string>';
}

export function buildRuntimeCommandHelp(
  domain: string,
  action: string,
): string[] {
  const operation = getRuntimeOperationByCliPath(domain, action);
  if (!operation) {
    return [`Unknown ${domain} command "${action}".`];
  }

  const writesScreenshot =
    operation.mcpName === 'browser_screenshot' ||
    operation.mcpName === 'browser_filmstrip' ||
    operation.mcpName === 'scene_screenshot' ||
    operation.mcpName === 'scene_render_file' ||
    operation.mcpName === 'asset_render_preview' ||
    operation.mcpName === 'ui_render_preview';

  const lines = [
    `Usage: iwsdk ${domain} ${action} [--input-json <json>] [--timeout <ms>] [--raw]${
      writesScreenshot ? ' [--output-file <path>]' : ''
    }`,
    '',
    `Description: ${operation.description}`,
    // A Node-only front end has no MCP server and no headsets.
    ...(isNodeAgentProfile()
      ? []
      : [
          `MCP tool: ${operation.mcpName}`,
          `WebSocket method: ${operation.wsMethod}`,
        ]),
    '',
    'Parameters:',
  ];

  const properties = operation.inputSchema.properties ?? {};
  const required = new Set(operation.inputSchema.required ?? []);
  const propertyEntries = Object.entries(properties).filter(
    ([name]) =>
      !isNodeAgentProfile() ||
      (name !== 'expectedTab' && name !== 'runtimeTarget'),
  );
  if (propertyEntries.length === 0) {
    lines.push('  (none)');
  } else {
    for (const [name, schema] of propertyEntries) {
      lines.push(
        ...formatSchemaPropertyLines(name, schema, required.has(name)),
      );
    }
  }

  lines.push(
    '',
    'Example:',
    `  iwsdk ${domain} ${action} --input-json '${JSON.stringify(
      RUNTIME_HELP_EXAMPLES[operation.mcpName] ??
        schemaExample(operation.inputSchema),
    )}'`,
    '',
    'Options:',
    '  --input-json <json>',
    '  --timeout <ms>',
    '  --raw',
  );
  if (writesScreenshot) {
    lines.push(
      '  --output-file <path>   Write the PNG to this path and return screenshotPath; takes precedence over --raw',
    );
  }
  if (operation.mcpName === 'browser_screenshot') {
    lines.push(
      '  --views front,left,right   Agent time: the XR self-review in one call. Enters XR if needed, points the',
      '                             headset at each view (front, left, right, down, up, back), advances 1 frame',
      '                             and writes <output-dir>/<view>.png (default artifacts/views)',
      '  --output-dir <dir>         Where --views writes its images',
    );
  }
  if (operation.mcpName === 'ecs_step') {
    lines.push(
      '  --frames <count>      Alias for input count',
      '  --count <count>       Alias for input count',
      '  --delta <seconds>     Alias for input delta',
    );
  }
  if (operation.mcpName === 'browser_filmstrip') {
    lines.push(
      '  --count <frames>      Alias for input count',
      '  --every <frames>      Alias for input every',
      '  --format <png|jpeg>   Alias for input format',
    );
  }
  if (operation.mcpName === 'browser_set_muted') {
    lines.push('  --muted <true|false>  Alias for input muted');
  }
  if (operation.mcpName === 'browser_reload_page') {
    lines.push(
      '  --boot <ready|none>   Alias for input boot (agent time; see iwsdk clock --help)',
    );
  }
  if (operation.mcpName === 'browser_get_console_logs') {
    lines.push(
      '  --level <levels>      Comma-separated log-level alias',
      '  --count <count>       Maximum log-count alias',
      '  --pattern <regex>     Message-pattern alias',
      '  --since <timestamp>   Timestamp alias',
    );
  }

  return lines;
}

export function buildRuntimeDomainHelp(domain: string): string[] {
  const operations = RUNTIME_OPERATIONS.filter(
    (operation) => operation.domain === domain,
  );
  if (operations.length === 0) {
    return [`Unknown command group "${domain}".`];
  }
  const actions = operations.map(
    (operation) => `  ${operation.action.padEnd(24)} ${operation.description}`,
  );
  if (domain === 'browser') {
    actions.push(
      `  ${'run'.padEnd(24)} Run trusted workspace automation code against the existing managed runtime (requires explicit dev-server opt-in).`,
    );
  }
  return [
    `Usage: iwsdk ${domain} <action>`,
    '',
    'Actions:',
    ...actions,
    '',
    `Run "iwsdk ${domain} <action> --help" for parameters.`,
  ];
}

export function buildMcpInspectHelp(): string[] {
  return [
    'Usage: iwsdk mcp inspect [--tool <mcpName>]',
    '',
    'Options:',
    '  --tool <mcpName>   Show description and input schema for one runtime tool',
  ];
}

export function buildBrowserRunHelp(): string[] {
  return [
    'Usage: iwsdk browser run <workspace-script.mjs> [--timeout <ms>] [--sha256 <hex>] [--workspace <path>]',
    '',
    'Run trusted local automation code against the existing managed runtime.',
    'Start the dev server with --allow-browser-automation first.',
    'The script must stay inside the workspace and export a default function or named run function.',
    '',
    'Chromium: it receives { browser, context, page, frame, cdp, workspaceRoot } (Playwright objects).',
    'IWSDK owns the managed browser, context, and page; destructive close operations are blocked.',
    '',
    'Node runtime: it receives { page, frame, runtime: "node", signal, workspaceRoot }. page (and frame) is a',
    'facade whose calls (evaluate, screenshot as PNG, mouse, keyboard, url, title) run on the page the lease holds,',
    'between frames; browser, context and cdp are there but throw (no browser, DOM layout or CDP), and nothing in',
    'the script can wait for time (page.reload, waitForTimeout: run iwsdk browser reload / clock advance outside it).',
    '',
    'Options:',
    '  --timeout <ms>       Script timeout. Defaults to 60000.',
    "  --sha256 <hex>       The entry file's expected sha256 (agent-time journals record it); a different",
    '                       file still runs, with a warning on stderr.',
    '  --workspace <path>   Resolve a running IWSDK workspace explicitly.',
  ];
}

export function buildReferenceCommandHelp(action?: string): string[] {
  if (action === 'status') {
    return [
      'Usage: iwsdk reference status',
      '',
      'Show whether @iwsdk/reference is installed and its bundled corpus loads.',
    ];
  }

  if (action === 'warmup') {
    return [
      'Usage: iwsdk reference warmup',
      '',
      'Check that the corpus bundled with @iwsdk/reference loads.',
      'Kept for compatibility; nothing is downloaded and queries work right after install.',
    ];
  }

  if (action === 'inspect') {
    return [
      'Usage: iwsdk reference inspect [--tool <name>] [--raw]',
      '',
      'Inspect the reference tool catalog exported by @iwsdk/reference.',
      '',
      'Options:',
      '  --tool <name>   Show one reference tool by CLI or MCP name',
      '  --raw           Emit the raw inspect payload',
    ];
  }

  if (action) {
    const field = REFERENCE_POSITIONAL_FIELDS[action];
    return [
      field
        ? `Usage: iwsdk reference ${action} [<${field}>] [--input-json <json>] [--raw]`
        : `Usage: iwsdk reference ${action} [--input-json <json>] [--raw]`,
      '',
      'Run a reference query using the workspace-installed @iwsdk/reference package.',
      '',
      ...(field
        ? [`The positional text sets "${field}"; --input-json fields win.`, '']
        : []),
      'Options:',
      '  --input-json <json>   JSON payload matching the reference tool schema',
      '  --raw                 Emit the raw query payload',
    ];
  }

  return [
    'Usage: iwsdk reference <subcommand>',
    '',
    'Subcommands:',
    '  status',
    '  warmup',
    '  inspect [--tool <name>] [--raw]',
    '  search [<query>] [--input-json <json>] [--raw]',
    '  relationship [--input-json <json>] [--raw]',
    '  api [<name>] [--input-json <json>] [--raw]',
    '  file [<file_path>] [--input-json <json>] [--raw]',
    '  components [--input-json <json>] [--raw]',
    '  systems [--input-json <json>] [--raw]',
    '  dependents [<api_name>] [--input-json <json>] [--raw]',
    '  examples [<api_name>] [--input-json <json>] [--raw]',
  ];
}

/**
 * `iwsdk dev up|restart` options. `nodeAgent`: offered by a Node-only, agent-time front end (`runCli({ profile:
 * 'node-agent' })`); the others ask for Chromium, a person-watched session or a headset.
 */
export const DEV_UP_OPTIONS: ReadonlyArray<{
  flag: string;
  key: string;
  help: string[];
  nodeAgent?: true;
}> = [
  {
    flag: '--ai-mode <mode>',
    key: 'aiMode',
    help: ['AI session: agent (headless) or collaborate (headed)'],
  },
  {
    flag: '--headless',
    key: 'headless',
    help: ['Launch the managed browser headlessly'],
  },
  {
    flag: '--headed',
    key: 'headed',
    help: ['Launch the managed browser headed (default)'],
  },
  {
    flag: '--open',
    key: 'open',
    help: ['Open the managed browser on startup (default)'],
  },
  {
    flag: '--no-open',
    key: 'noOpen',
    help: [
      'Do not open the managed browser on startup (not with --clock agent)',
    ],
  },
  {
    flag: '--native-xr-control',
    key: 'nativeXrControl',
    help: ['Control native Quest WebXR through ADB-reversed localhost'],
  },
  {
    flag: '--screenshot-width <pixels>',
    key: 'screenshotWidth',
    help: ['Positive screenshot width; default behavior is 800px'],
    nodeAgent: true,
  },
  {
    flag: '--screenshot-height <pixels>',
    key: 'screenshotHeight',
    help: ['Positive screenshot height; default behavior is 800px'],
    nodeAgent: true,
  },
  {
    flag: '--runtime <chromium|node|auto>',
    key: 'runtime',
    help: [
      'Managed runtime: chromium (default, real time), node (headless, no',
      'browser: the app runs in a Node process, always on agent time) or',
      'auto (node for --clock agent on GPU-less Linux, else chromium)',
    ],
  },
  {
    flag: '--clock <agent|realtime>',
    key: 'clock',
    help: [
      'agent: agent-controlled time (the Node runtime; headless; implied by',
      '--runtime node); the app is frozen between frames and only',
      '"iwsdk clock advance" moves time. Exits 2 when the app is not ready',
      '(see iwsdk clock --help). realtime (default): real time, in Chromium',
    ],
  },
  {
    flag: '--boot <ready|none>',
    key: 'boot',
    help: [
      'With --clock agent: advance until the app is ready (default), or freeze',
      "before the page's scripts run",
    ],
    nodeAgent: true,
  },
  {
    flag: '--seed <n>',
    key: 'seed',
    help: ['With --clock agent: the random seed of the run (default 1)'],
    nodeAgent: true,
  },
  {
    flag: '--allow-browser-automation',
    key: 'allowBrowserAutomation',
    help: [
      'Enable the local browser run scripts (Playwright, or page calls',
      'through the dev server on the Node runtime)',
    ],
  },
  {
    flag: '--foreground',
    key: 'foreground',
    help: ['Keep the package-manager process attached'],
    nodeAgent: true,
  },
  {
    flag: '--timeout <milliseconds>',
    key: 'timeout',
    help: [
      'Runtime readiness timeout (default: 60000; 180000 with --clock agent)',
    ],
    nodeAgent: true,
  },
  {
    flag: '--raw',
    key: 'raw',
    help: ['Print the result object without the {ok, data} envelope'],
    nodeAgent: true,
  },
  {
    flag: '--workspace <path>',
    key: 'workspace',
    help: ['Select an IWSDK application explicitly'],
    nodeAgent: true,
  },
];

export function buildDevCommandHelp(action?: string): string[] {
  if (action === 'up' || action === 'restart') {
    const nodeAgent = isNodeAgentProfile();
    return [
      `Usage: iwsdk dev ${action} [options]`,
      '',
      nodeAgent
        ? 'Start the dev server and the Node runtime on agent time.'
        : 'Start the project runtime with operator-owned managed-session settings.',
      '',
      'Options:',
      ...DEV_UP_OPTIONS.filter(
        (option) => !nodeAgent || option.nodeAgent,
      ).flatMap((option) =>
        option.help.map(
          (line, index) =>
            `  ${(index === 0 ? option.flag : '').padEnd(30)} ${line}`,
        ),
      ),
    ];
  }

  return [
    'Usage: iwsdk dev <subcommand>',
    '',
    'Subcommands:',
    '  up [options]',
    '  restart [options]',
    '  down [--workspace <path>]',
    '  status [--workspace <path>]',
    '  logs [--tail <lines>] [--workspace <path>]',
    ...(isNodeAgentProfile() ? [] : ['  open [--workspace <path>]']),
  ];
}

export function buildAgentsCommandHelp(): string[] {
  return [
    'Usage: iwsdk agents sync|check [--tools claude,codex,...] [--force] [--workspace <path>]',
    '',
    'Installs the coding-agent guidance (AGENTS.md block, skills, rules) that ships',
    'with the installed @iwsdk/core, so it always matches the IWSDK release in use.',
    '',
    'Subcommands:',
    '  sync    Install or refresh the guidance. Files IWSDK wrote and nobody edited',
    '          are replaced, retired IWSDK files are removed, and edited files are',
    '          reported and left alone.',
    '  check   Report differences without writing; exits 1 when the guidance is not',
    '          current (for CI).',
    '',
    'Options:',
    '  --tools <list>      claude, cursor, copilot, codex, opencode (default: all)',
    '  --force             also replace edited files and files IWSDK does not own',
    '  --workspace <path>  project directory (default: nearest package.json)',
  ];
}

export function buildUpgradeCommandHelp(): string[] {
  return [
    'Usage: npx @iwsdk/cli@latest upgrade [--to <version>] [--dry-run] [--no-install] [--workspace <path>]',
    '',
    'Upgrades every @iwsdk/* dependency in the release group to this CLI release',
    '(or --to), keeping ^ and ~ ranges, and aligns the Three.js alias with the new',
    '@iwsdk/core. First it asks the registry the install will use (from the npm or',
    'Yarn settings the install reads; npm_config_registry overrides it for npm,',
    'pnpm and Yarn 1 unless an @iwsdk scope registry is set) for the release, and',
    'changes nothing if the release is missing there; if the registry cannot be',
    'asked, it goes on and aligns Three.js after the install. Then it installs with',
    "the project's package manager (found from the nearest lockfile), refreshes the",
    'coding-agent guidance the project already has, and checks iwsdk.config.json',
    'against the new release. It writes to .iwsdk/migrations/ (gitignored) a',
    'migration guide for each release boundary crossed and release-notes.md with',
    'every change in between. Run it with @latest so the newest migration guides',
    'and release notes are available.',
    '',
    'Options:',
    '  --to <version>      target IWSDK version (default: this CLI version)',
    '  --dry-run           report the planned changes without writing anything (asks the registry)',
    '  --no-install        update package.json without installing',
    '  --workspace <path>  project directory',
  ];
}

export function usageLines(): string[] {
  return [
    'Usage: iwsdk <command> [subcommand] [--help]',
    '',
    'Commands:',
    '  status',
    '  dev up|restart [--ai-mode <mode>] [--runtime <chromium|node|auto>] [--clock agent|realtime] [--headed|--headless] [--open|--no-open]',
    '  runtime status|targets|wait|recover|pair-headset',
    '  dev down|logs|open|status',
    '  adapter sync|status|prune|prompt',
    '  agents sync|check [--tools <list>] [--force]',
    '  bundle report [--workspace <path>]',
    '  upgrade [--to <version>] [--dry-run] [--no-install]',
    '  reference status|warmup|inspect|search|relationship|api|file|components|systems|dependents|examples',
    '  mcp stdio|inspect [--tool <mcpName>]',
    '  xr <action>',
    '  browser <action>|run <script>',
    '  asset <action>',
    '  scene <action>',
    '  ui <action>',
    '  ecs <action>',
    '  clock status|advance|cancel   Agent-controlled time (iwsdk clock --help)',
  ];
}

export function buildBundleCommandHelp(): string[] {
  return [
    'Usage: iwsdk bundle report [--workspace <path>]',
    '',
    'Build the app for production into a temporary directory and report, for',
    'each optional IWSDK feature: whether it downloads at startup, its gzipped',
    'chunk size, what in the project uses it (iwsdk.config.json, scenes, app',
    'imports, .uikitml files), and whether iwsdkDev({ bundle: { exclude } })',
    'can drop it. The output ends with the exclude setting to use.',
  ];
}
