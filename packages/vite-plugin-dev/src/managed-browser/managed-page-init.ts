/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ManagedRenderMode } from './render-mode.js';

export interface ManagedPageInitOptions {
  renderMode: ManagedRenderMode;
  traceEnabled: boolean;
}

/**
 * The scripts every managed runtime evaluates in the application page before its own scripts (Playwright
 * `addInitScript` in Chromium, the realm's init scripts in the Node runtime), so both runtimes start the app with
 * the same managed-session globals.
 */
export function managedPageInitScripts(
  options: ManagedPageInitOptions,
): string[] {
  const scripts: string[] = [];
  // Re-emit unhandled promise rejections through the console capture.
  scripts.push(`window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const text = reason instanceof Error ? reason.stack || \`\${reason.name}: \${reason.message}\` : String(reason);
  console.error(\`[unhandledrejection] \${text}\`);
});`);
  scripts.push(`window.__IWER_MCP_MANAGED = true;
window.__IWSDK_MCP_TRACE = ${JSON.stringify(options.traceEnabled)};
window.__IWSDK_MANAGED_BROWSER_TARGET = true;
window.__IWSDK_RENDER_MODE = ${JSON.stringify(options.renderMode)};`);
  return scripts;
}
