/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdk browser run` for sessions on the Node runtime: scripts get a Page-like facade whose calls (evaluate, input,
 * screenshot) go to the dev server over the browser lease's own connection, and run on the page the lease holds, as
 * steps of the session's one operation. There is no CDP: the runtime has no Page, DOM, Network or Input domains, and
 * the facade says so instead of failing silently. Sessions are on agent time: a script runs between frames and can't
 * wait for time.
 */

const NOT_AVAILABLE =
  'is not available in the Node runtime (no browser, contexts, DOM layout or CDP); use page.evaluate, page.screenshot, page.mouse and page.keyboard, or restart with --runtime chromium';

/** The lease's page calls (browser-lease.ts `call`). */
export interface NodeLeaseCalls {
  call(name: string, args?: Record<string, unknown>): Promise<any>;
}

function unavailable(name: string): any {
  return new Proxy(
    {},
    {
      get(_target, property) {
        if (property === 'then') {
          return undefined;
        }
        throw new Error(`${name}.${String(property)} ${NOT_AVAILABLE}`);
      },
    },
  );
}

/** The facade `browser run` scripts receive on the Node runtime. */
export async function createNodeRuntimeFacade(lease: NodeLeaseCalls): Promise<{
  page: any;
  cdp: any;
  browser: any;
  context: any;
}> {
  const evaluate = (fn: unknown, arg?: unknown) =>
    lease.call('evaluate', {
      functionSource:
        typeof fn === 'function' ? fn.toString() : `() => (${String(fn)})`,
      arg: arg ?? null,
    });
  let pointer = { x: 0, y: 0 };
  const input = (events: unknown[]) => lease.call('input', { events });
  const keyCode = (key: string) =>
    /^[a-z]$/i.test(key)
      ? `Key${key.toUpperCase()}`
      : /^[0-9]$/.test(key)
        ? `Digit${key}`
        : key;
  const lastUrl = String((await lease.call('status')).url);
  const ownsTime = (what: string, instead: string) =>
    Object.assign(
      new Error(
        `${what}: on agent time only \`iwsdk clock advance\` moves time, and a script runs between frames. ${instead}`,
      ),
      { code: 'clock_owns_time' },
    );
  const page: any = {
    evaluate,
    async waitForFunction() {
      throw ownsTime(
        'page.waitForFunction',
        "Run `iwsdk clock advance <length> --until 'js <expression>'` instead.",
      );
    },
    waitForTimeout: (ms: number) =>
      Promise.reject(
        ownsTime(
          'page.waitForTimeout',
          Number.isFinite(ms) && ms > 0
            ? `Run \`iwsdk clock advance ${ms}ms\` between scripts instead.`
            : 'Run `iwsdk clock advance <length>` between scripts instead.',
        ),
      ),
    url: () => lastUrl,
    async title() {
      return evaluate(() => (globalThis as any).document.title);
    },
    async reload() {
      throw ownsTime(
        'page.reload',
        'Run `iwsdk browser reload` (it boots the new page) outside the script.',
      );
    },
    async screenshot(options: { type?: 'png' | 'jpeg'; path?: string } = {}) {
      if (options.type === 'jpeg') {
        throw new Error(
          'page.screenshot({ type: "jpeg" }) is not available in the Node runtime; use PNG',
        );
      }
      const shot = await lease.call('screenshot');
      const bytes = Buffer.from(shot.base64, 'base64');
      if (options.path) {
        const fs = await import('fs');
        fs.writeFileSync(options.path, bytes);
      }
      return bytes;
    },
    mouse: {
      async move(x: number, y: number) {
        pointer = { x, y };
        await input([{ kind: 'pointer', type: 'move', x, y }]);
      },
      async down(options: { button?: string } = {}) {
        await input([
          {
            kind: 'pointer',
            type: 'down',
            ...pointer,
            button: options.button ?? 'left',
          },
        ]);
      },
      async up(options: { button?: string } = {}) {
        await input([
          {
            kind: 'pointer',
            type: 'up',
            ...pointer,
            button: options.button ?? 'left',
          },
        ]);
      },
      async click(x: number, y: number, options: { button?: string } = {}) {
        pointer = { x, y };
        await input([
          { kind: 'pointer', type: 'move', x, y },
          { kind: 'click', x, y, button: options.button ?? 'left' },
        ]);
      },
      async wheel(deltaX: number, deltaY: number) {
        await input([{ kind: 'wheel', ...pointer, deltaX, deltaY }]);
      },
    },
    keyboard: {
      down: (key: string) =>
        input([{ kind: 'key', type: 'down', key, code: keyCode(key) }]),
      up: (key: string) =>
        input([{ kind: 'key', type: 'up', key, code: keyCode(key) }]),
      press: (key: string) =>
        input([
          { kind: 'key', type: 'down', key, code: keyCode(key) },
          { kind: 'key', type: 'up', key, code: keyCode(key) },
        ]),
      async type(text: string) {
        for (const ch of text) {
          await input([
            { kind: 'key', type: 'down', key: ch, code: keyCode(ch) },
            { kind: 'key', type: 'up', key: ch, code: keyCode(ch) },
          ]);
        }
      },
    },
    mainFrame: () => page,
    context: () => unavailable('context'),
    locator: () => {
      throw new Error(`page.locator ${NOT_AVAILABLE}`);
    },
    goto: () => {
      throw new Error(`page.goto ${NOT_AVAILABLE}`);
    },
    close: () => {
      throw new Error(
        'The managed application page is owned by IWSDK; direct close operations are blocked in browser run scripts.',
      );
    },
  };
  return {
    page,
    cdp: unavailable('cdp'),
    browser: unavailable('browser'),
    context: unavailable('context'),
  };
}
