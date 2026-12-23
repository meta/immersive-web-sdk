/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from 'playwright';
import {
  PLAYWRIGHT_TYPE_MAP,
  type ManagedBrowserConsole,
} from './console-capture.js';

/** Feeds the managed Chromium page's events into the shared event log. */
export function attachPlaywrightConsole(
  log: ManagedBrowserConsole,
  page: Page,
): void {
  page.on('console', (msg) => {
    const type = msg.type() as string;
    const text = msg.text() as string;
    const level = PLAYWRIGHT_TYPE_MAP[type];
    if (!level) {
      // Not kept in the log (`dir`, `table`, `assert`, ...), only printed.
      log.echoConsole(type, text);
      return;
    }
    const location = msg.location();
    const handles = msg.args().slice(0, 10);
    const entry = log.recordConsole({
      level,
      type,
      text,
      args: handles.map((argument) => argument.toString()),
      url: location.url || undefined,
      lineNumber: location.lineNumber,
      columnNumber: location.columnNumber,
    });
    log.updateArgs(entry, () =>
      Promise.all(
        handles.map(async (argument) => {
          try {
            const value = await argument.jsonValue();
            const serialized = JSON.stringify(value);
            return serialized == null ? String(value) : serialized;
          } catch {
            return argument.toString();
          }
        }),
      ),
    );
  });

  page.on('pageerror', (err) => {
    const text =
      err.stack || (err.name ? `${err.name}: ${err.message}` : err.message);
    log.recordPageError(text, page.url());
  });

  page.on('requestfailed', (request) => {
    const frameUrl = (() => {
      try {
        return request.frame().url();
      } catch {
        return undefined;
      }
    })();
    log.recordRequestFailed({
      failure: request.failure()?.errorText ?? 'Request failed',
      frameUrl,
      method: request.method(),
      resourceType: request.resourceType(),
      url: request.url(),
    });
  });

  page.on('dialog', (dialog) => {
    log.recordDialog(dialog.type(), dialog.message(), page.url());
    void dialog.dismiss().catch(() => {});
  });

  page.on('download', (download) => {
    log.recordDownload(download.suggestedFilename(), download.url());
  });

  page.on('popup', (popup) => {
    log.recordPopup(popup.url());
  });

  page.on('framenavigated', (frame) => {
    log.recordNavigation(frame.url());
  });
}
