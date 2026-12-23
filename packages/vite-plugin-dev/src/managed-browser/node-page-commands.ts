/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The page commands the dev server implements on top of a Node runtime page (`browser snapshot`, `browser interact`,
 * `browser screenshot`), run by the NodeSession as operations on its current page (`SessionPage`, runtime-node
 * host/session.ts). They share request validation and screenshot encoding with Chromium (interaction.ts,
 * screenshot-encoding.ts).
 *
 * What Node cannot match is reported, never faked: there is no HTML layout, so snapshot elements have no boxes
 * (`bounds: null`, `limitations` says why), element screenshots of non-canvas refs and coordinate hit tests on HTML
 * fail with `not_supported_in_node_runtime`.
 */
import type {
  HostPageCommand,
  InputEvent,
  SessionPage,
} from '@iwsdk/runtime-node';
import type { BrowserApplicationMetadata } from './application-surface.js';
import type {
  BrowserInteractionRequest,
  BrowserInteractionResult,
  BrowserInteractionStep,
  BrowserScreenshotOptions,
  BrowserSnapshotElement,
  BrowserSnapshotRequest,
  BrowserSnapshotResult,
} from './interaction.js';
import {
  validateInteractionRequest,
  validateInteractionStep,
} from './interaction.js';
import { nodeOnlyCli } from './runtime-selection.js';
import { encodeScreenshot } from './screenshot-encoding.js';

/** The error code for an operation the Node runtime cannot perform (no HTML layout, no browser chrome). */
export const NOT_SUPPORTED_IN_NODE_RUNTIME = 'not_supported_in_node_runtime';

/** A command's page was replaced while it ran (it navigated, or hung and was relaunched); applied. */
export const CLOCK_PAGE_REPLACED = 'clock_page_replaced';

/** The keys of `Shift+A`, in order. A `+` at the end is the key itself (`+`, `Shift++`). */
export function comboKeys(combo: string): string[] {
  return combo.split(/\+(?=.)/);
}

const SNAPSHOT_LIMITATIONS = [
  'The Node runtime has no HTML layout engine: elements have no bounds, and visibility is inferred from the hidden attribute only.',
  'Use canvas points (browser interact --point) or element refs for input; hitting HTML at coordinates is unavailable.',
];

function notSupported(message: string): Error {
  return Object.assign(new Error(message), {
    code: NOT_SUPPORTED_IN_NODE_RUNTIME,
    outcome: 'not_executed',
    retryable: false,
  });
}

/** Agent-time refusals for steps that would wait for time. */
function clockOwnsTime(command: string, instead: string): Error {
  return Object.assign(
    new Error(
      `On agent time only \`iwsdk clock advance\` moves time, so ${command} would wait forever. ${instead}`,
    ),
    { code: 'clock_owns_time', outcome: 'not_executed', retryable: false },
  );
}

/** The application the commands report: the session's page (by its number in the run) and its URL. */
function metadata(page: SessionPage): BrowserApplicationMetadata {
  return {
    id: 'node',
    generation: page.page,
    outerUrl: page.url,
    url: page.url,
    workspaceFramed: false,
  };
}

/** The host page commands of a session, with its snapshot refs (they are valid until the next snapshot or page). */
export function nodePageCommands(options: {
  screenshotSize: { width: number; height: number };
}): Record<string, HostPageCommand> {
  const refs = new Map<string, string>();
  let refsPage = -1;
  let snapshotSeq = 0;
  let pointer = { x: 0, y: 0 };

  const selectorForRef = (page: SessionPage, ref: string): string => {
    const selector = refsPage === page.page ? refs.get(ref) : undefined;
    if (!selector) {
      throw Object.assign(
        new Error(
          `Unknown or stale browser ref ${ref}; take a new snapshot (browser snapshot) and use its refs.`,
        ),
        { code: 'stale_browser_ref', retryable: true },
      );
    }
    return selector;
  };

  const screenshot = async (
    page: SessionPage,
    request: BrowserScreenshotOptions,
  ) => {
    if (request.ref) {
      const selector = selectorForRef(page, request.ref);
      const isCanvas = await page.read(
        (s: string) => document.querySelector(s)?.localName === 'canvas',
        selector,
      );
      if (!isCanvas) {
        throw notSupported(
          `Element screenshots need HTML layout; the Node runtime can capture only the app canvas (ref ${request.ref} is not a canvas). Omit --ref to capture the canvas${nodeOnlyCli() ? '' : ', or restart with --runtime chromium'}.`,
        );
      }
    }
    // fullPage: the canvas is the page (no HTML layout to extend). The capture is the kept frame (the last image an
    // advance drew): looking never moves time.
    const format = request.format ?? 'png';
    const quality = Math.min(100, Math.max(20, request.quality ?? 90));
    const pixels = await page.capture();
    const encoded = await encodeScreenshot(
      pixels,
      format,
      quality,
      options.screenshotSize,
    );
    return {
      bytes: encoded.bytes,
      metadata: {
        ...metadata(page),
        downscaled: encoded.downscaled,
        height: encoded.height,
        mimeType: encoded.mimeType,
        width: encoded.width,
      },
    };
  };

  const snapshot = async (
    page: SessionPage,
    request: BrowserSnapshotRequest,
  ): Promise<BrowserSnapshotResult> => {
    const maxNodes = Math.min(Math.max(request.maxNodes ?? 200, 1), 1000);
    const maxText = Math.min(Math.max(request.maxTextLength ?? 200, 0), 2000);
    const rootSelector = request.rootRef
      ? selectorForRef(page, request.rootRef)
      : null;
    const raw = await page.read(collectNodeSnapshot, {
      maxNodes,
      maxText,
      rootSelector,
    });
    const snapshotId = `node-${++snapshotSeq}`;
    refs.clear();
    refsPage = page.page;
    const elements: BrowserSnapshotElement[] = raw.elements.map(
      (element, index) => {
        const ref = `${snapshotId}-e${index + 1}`;
        refs.set(ref, element.selector);
        return {
          bounds: null,
          disabled: element.disabled,
          focused: element.focused,
          name: element.name,
          ref,
          role: element.role,
          tag: element.tag,
          text: element.text,
          visible: element.visible,
          ...(element.checked == null ? {} : { checked: element.checked }),
          ...(element.selected == null ? {} : { selected: element.selected }),
        };
      },
    );
    return {
      application: metadata(page),
      elements,
      snapshotId,
      truncated: raw.truncated,
      runtime: 'node',
      limitations: SNAPSHOT_LIMITATIONS,
    };
  };

  /**
   * Checks a step before any step of its batch runs: its shape, the fields its action needs, the refs it names and
   * that it doesn't wait. Only what the page can answer (a locator, a canvasRef's element) is left for the step.
   */
  const preflightStep = (page: SessionPage, raw: unknown): void => {
    try {
      validateInteractionStep(raw);
    } catch (error) {
      throw Object.assign(error as Error, {
        code: 'invalid_interaction_step',
        retryable: false,
      });
    }
    const step = raw as BrowserInteractionStep;
    const invalid = (message: string) =>
      Object.assign(new Error(message), {
        code: 'invalid_interaction_step',
        retryable: false,
      });
    const hasTarget = Boolean(step.ref || step.locator);
    switch (step.action) {
      case 'click':
      case 'doubleClick':
      case 'hover':
      case 'fill':
      case 'type':
      case 'clear':
      case 'check':
      case 'uncheck':
      case 'select':
        if (!step.point && !hasTarget) {
          throw invalid(`${step.action} requires ref, locator or point`);
        }
        if (
          step.point &&
          !['click', 'doubleClick', 'hover'].includes(step.action)
        ) {
          throw invalid(`${step.action} requires ref or locator`);
        }
        break;
      case 'pointerMove':
        if (!step.point) {
          throw invalid('pointerMove requires point');
        }
        break;
      case 'drag':
        if (!step.point || !step.targetPoint) {
          throw notSupported(
            'drag between elements needs HTML layout; drag between canvas points (point and targetPoint) instead.',
          );
        }
        break;
      case 'press':
      case 'keyDown':
      case 'keyUp':
        if (!step.key) {
          throw invalid(`${step.action} requires key`);
        }
        break;
      case 'wait':
        throw clockOwnsTime(
          'an interact wait',
          step.durationMs != null
            ? `Split the batch there: send the steps before the wait, run \`iwsdk clock advance ${step.durationMs}ms\`, then send the steps after it.`
            : 'Split the batch there: send the steps before the wait, run `iwsdk clock advance <length> --until <condition>` (e.g. `iwsdk clock advance 5s --until "quiet for 500ms"`), then send the steps after it.',
        );
    }
    if (
      (step.action === 'fill' || step.action === 'type') &&
      step.value == null
    ) {
      throw invalid(`${step.action} requires value`);
    }
    if (
      step.action === 'select' &&
      (step.values ?? (step.value == null ? [] : [step.value])).length === 0
    ) {
      throw invalid('select requires value or values');
    }
    for (const ref of [
      step.ref,
      step.targetRef,
      step.point?.canvasRef,
      step.targetPoint?.canvasRef,
    ]) {
      if (ref) {
        selectorForRef(page, ref);
      }
    }
  };

  const target = async (
    page: SessionPage,
    step: BrowserInteractionStep,
  ): Promise<string> => {
    if (step.ref) {
      return selectorForRef(page, step.ref);
    }
    if (step.locator) {
      const selector = await page.read(resolveNodeLocator, step.locator);
      if (!selector) {
        throw Object.assign(
          new Error(`No element matches ${JSON.stringify(step.locator)}`),
          { retryable: true },
        );
      }
      return selector;
    }
    throw new Error(`${step.action} requires ref, locator or point`);
  };

  const point = async (
    page: SessionPage,
    p: NonNullable<BrowserInteractionStep['point']>,
  ): Promise<{ x: number; y: number }> => {
    if (p.canvasRef) {
      const selector = selectorForRef(page, p.canvasRef);
      const isCanvas = await page.read(
        (s: string) => document.querySelector(s)?.localName === 'canvas',
        selector,
      );
      if (!isCanvas) {
        throw notSupported(`canvasRef ${p.canvasRef} is not a canvas`);
      }
    }
    // The app canvas fills the viewport, so canvas and page coordinates are the same.
    return { x: p.x, y: p.y };
  };

  const send = async (page: SessionPage, events: InputEvent[]) => {
    await page.input(events);
  };

  const runStep = async (
    page: SessionPage,
    step: BrowserInteractionStep,
  ): Promise<void> => {
    const button = step.button ?? 'left';
    switch (step.action) {
      case 'click':
      case 'doubleClick':
      case 'hover': {
        if (step.point) {
          const p = await point(page, step.point);
          pointer = p;
          if (step.action === 'hover') {
            await send(page, [
              { kind: 'pointer', type: 'move', x: p.x, y: p.y },
            ]);
            return;
          }
          const clicks: InputEvent[] = [
            { kind: 'pointer', type: 'move', x: p.x, y: p.y },
            { kind: 'click', x: p.x, y: p.y, button },
          ];
          if (step.action === 'doubleClick') {
            clicks.push({ kind: 'click', x: p.x, y: p.y, button });
          }
          await send(page, clicks);
          return;
        }
        const selector = await target(page, step);
        await send(page, [
          {
            kind: 'selector',
            action: step.action === 'hover' ? 'hover' : 'click',
            selector,
          },
        ]);
        if (step.action === 'doubleClick') {
          await send(page, [{ kind: 'selector', action: 'click', selector }]);
          await page.evaluate(
            (s: string) =>
              document.querySelector(s)?.dispatchEvent(
                new MouseEvent('dblclick', {
                  bubbles: true,
                  cancelable: true,
                }),
              ),
            selector,
          );
        }
        return;
      }
      case 'pointerMove':
        pointer = await point(page, step.point!);
        await send(page, [{ kind: 'pointer', type: 'move', ...pointer }]);
        return;
      case 'pointerDown':
      case 'pointerUp':
        await send(page, [
          {
            kind: 'pointer',
            type: step.action === 'pointerDown' ? 'down' : 'up',
            ...pointer,
            button,
          },
        ]);
        return;
      case 'wheel':
      case 'scroll': {
        if (step.point) {
          pointer = await point(page, step.point);
        } else if (step.ref || step.locator) {
          await send(page, [
            {
              kind: 'selector',
              action: 'hover',
              selector: await target(page, step),
            },
          ]);
        }
        await send(page, [
          {
            kind: 'wheel',
            ...pointer,
            deltaX: step.deltaX ?? 0,
            deltaY: step.deltaY ?? 0,
          },
        ]);
        return;
      }
      case 'drag': {
        const from = await point(page, step.point!);
        const to = await point(page, step.targetPoint!);
        const moves: InputEvent[] = [];
        for (let i = 1; i <= 10; i++) {
          moves.push({
            kind: 'pointer',
            type: 'move',
            x: from.x + ((to.x - from.x) * i) / 10,
            y: from.y + ((to.y - from.y) * i) / 10,
          });
        }
        await send(page, [
          { kind: 'pointer', type: 'move', ...from },
          { kind: 'pointer', type: 'down', ...from, button },
          ...moves,
          { kind: 'pointer', type: 'up', ...to, button },
        ]);
        pointer = to;
        return;
      }
      case 'press':
      case 'keyDown':
      case 'keyUp': {
        if (step.ref || step.locator) {
          await send(page, [
            {
              kind: 'selector',
              action: 'focus',
              selector: await target(page, step),
            },
          ]);
        }
        const events: InputEvent[] = [];
        const keys = comboKeys(step.key!);
        const main = keys[keys.length - 1]!;
        if (step.action !== 'keyUp') {
          for (const key of keys) {
            events.push({ kind: 'key', type: 'down', key, code: keyCode(key) });
          }
        }
        if (step.action === 'press') {
          events.push({
            kind: 'key',
            type: 'up',
            key: main,
            code: keyCode(main),
          });
        }
        if (step.action !== 'keyDown') {
          for (const key of [...keys].reverse()) {
            if (step.action === 'press' && key === main) {
              continue;
            }
            events.push({ kind: 'key', type: 'up', key, code: keyCode(key) });
          }
        }
        await send(page, events);
        return;
      }
      case 'fill':
      case 'type':
      case 'clear': {
        const selector = await target(page, step);
        const ok = await page.evaluate(editElementValue, {
          selector,
          mode: step.action,
          value: step.value ?? '',
        });
        if (!ok) {
          throw Object.assign(
            new Error(`${step.action}: the target is not an editable element`),
            { retryable: false },
          );
        }
        return;
      }
      case 'check':
      case 'uncheck':
      case 'select': {
        const selector = await target(page, step);
        const values = step.values ?? (step.value == null ? [] : [step.value]);
        const ok = await page.evaluate(setElementChoice, {
          selector,
          mode: step.action,
          values,
        });
        if (!ok) {
          throw Object.assign(
            new Error(`${step.action}: the target cannot be ${step.action}ed`),
            { retryable: false },
          );
        }
        return;
      }
      default:
        throw new Error(
          `Unsupported browser interaction action: ${step.action}`,
        );
    }
  };

  /**
   * A batch: every step is checked first; then each step is journaled when it reaches the page (one line per
   * step, so a batch that fails part-way journals exactly what reached the app), and a step that makes the page
   * navigate or hang ends the batch (the session loads the next page once the batch has answered).
   */
  const interact = async (
    page: SessionPage,
    request: BrowserInteractionRequest,
  ): Promise<BrowserInteractionResult> => {
    validateInteractionRequest(request);
    const completed: BrowserInteractionResult['completed'] = [];
    const fail = async (
      step: unknown,
      index: number,
      error: unknown,
    ): Promise<BrowserInteractionResult> => {
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: string }).code ?? 'interact_step_failed';
      // A page lost before step `index` reached it: that step never ran (not_executed); lost after: it did (applied).
      const stepRan =
        (error as { outcome?: string }).outcome !== 'not_executed';
      const shot =
        code === CLOCK_PAGE_REPLACED
          ? null
          : await screenshot(page, { format: 'png' })
              .then((capture) => ({
                imageData: capture.bytes.toString('base64'),
                mimeType: 'image/png' as const,
              }))
              .catch(() => null);
      const ran = completed.length > 0;
      const ranText = ran
        ? `Steps 0-${index - 1} ran and are journaled; don't send them again. `
        : 'Nothing ran. ';
      let recovery: string;
      if (code === CLOCK_PAGE_REPLACED && !stepRan) {
        recovery = `${ranText}Step ${index} did not reach the page: the page was lost first (it crashed or was killed) and is relaunched (\`iwsdk clock status\` shows the new page). Send the batch${ran ? ` from step ${index}` : ''} again on the new page (take a fresh browser snapshot if it names an element).`;
      } else if (code === CLOCK_PAGE_REPLACED) {
        recovery = `Steps 0-${index} reached the page and are journaled; step ${index} made the page navigate, or hang so that it was relaunched (\`iwsdk clock status\` shows the new page). Don't send them again; steps after ${index} did not run.`;
      } else if (code === 'clock_owns_time') {
        recovery = `${ranText}${message.replace(/^.*?would wait forever\. /, '')}`;
      } else if (code === NOT_SUPPORTED_IN_NODE_RUNTIME) {
        recovery = `${ranText}This step needs HTML layout or browser chrome, which the Node runtime does not have. Use canvas points or refs, or restart with --runtime chromium.`;
      } else if (code === 'stale_browser_ref') {
        recovery = `${ranText}Take a fresh browser snapshot and send the batch${ran ? ` from step ${index}` : ''} with its refs.`;
      } else {
        recovery = `${ranText}Fix step ${index} (take a fresh browser snapshot if it names an element), then send the batch${ran ? ` from step ${index}` : ''} again.`;
      }
      return {
        application: metadata(page),
        completed,
        failure: {
          action:
            (step as BrowserInteractionStep | null)?.action ?? '<invalid>',
          index,
          message,
          recovery,
          retryable:
            (code !== CLOCK_PAGE_REPLACED || !stepRan) &&
            !ran &&
            code !== NOT_SUPPORTED_IN_NODE_RUNTIME &&
            code !== 'clock_owns_time' &&
            code !== 'invalid_interaction_step',
          screenshot: shot,
          snapshot: null,
          code,
          ...(code === CLOCK_PAGE_REPLACED
            ? {
                outcome: stepRan
                  ? ('applied' as const)
                  : ('not_executed' as const),
              }
            : {}),
        },
        success: false,
      };
    };
    for (const [index, step] of request.steps.entries()) {
      try {
        preflightStep(page, step);
      } catch (error) {
        return fail(step, index, error);
      }
    }
    const { steps: _steps, ...shared } = request as unknown as Record<
      string,
      unknown
    >;
    for (const [index, step] of request.steps.entries()) {
      const startedAt = Date.now();
      // The step's line is written when its first input or page code reaches the page (reads before it, such as
      // a locator that matches nothing, change nothing and journal nothing).
      let journaled = false;
      const write = () => {
        if (!journaled) {
          journaled = true;
          page.journal('browser_interact', { ...shared, steps: [step] });
        }
      };
      const stepPage: SessionPage = {
        ...page,
        page: page.page,
        url: page.url,
        input: (events) => {
          write();
          return page.input(events);
        },
        evaluate: (fn, arg) => {
          write();
          return page.evaluate(fn, arg);
        },
      };
      try {
        await runStep(stepPage, step);
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (journaled && code !== CLOCK_PAGE_REPLACED) {
          page.journalFailure(
            error instanceof Error ? error.message : String(error),
          );
        }
        return fail(step, index, error);
      }
      completed.push({
        action: step.action,
        durationMs: Date.now() - startedAt,
        index,
      });
      // A step can make the page navigate (a key that reloads it): the steps after it would reach a page that is
      // going away, so they don't run.
      if (index < request.steps.length - 1 && (await page.replaced())) {
        return fail(
          step,
          index,
          Object.assign(
            new Error(
              `Step ${index} made the page navigate (or reload); the app is on its next page.`,
            ),
            { code: CLOCK_PAGE_REPLACED },
          ),
        );
      }
    }
    return { application: metadata(page), completed, success: true };
  };

  return {
    browser_snapshot: (page, params) =>
      snapshot(page, params as BrowserSnapshotRequest),
    browser_interact: (page, params) =>
      interact(page, params as unknown as BrowserInteractionRequest),
    screenshot: async (page, params) => {
      const capture = await screenshot(
        page,
        params as BrowserScreenshotOptions,
      );
      return {
        ...capture.metadata,
        imageData: capture.bytes.toString('base64'),
      };
    },
  };
}

function keyCode(key: string): string {
  if (/^[a-z]$/i.test(key)) {
    return `Key${key.toUpperCase()}`;
  }
  if (/^[0-9]$/.test(key)) {
    return `Digit${key}`;
  }
  if (key === ' ') {
    return 'Space';
  }
  return key;
}

/** Runtime metrics under the names `browser profile` reports them, prefixed by their source. */
// --- page functions (serialized into the page: self-contained) --------------------------------------------------

interface NodeSnapshotElement {
  selector: string;
  tag: string;
  role: string;
  name: string;
  text: string;
  disabled: boolean;
  focused: boolean;
  visible: boolean;
  checked?: boolean;
  selected?: boolean;
}

function collectNodeSnapshot({
  maxNodes,
  maxText,
  rootSelector,
}: {
  maxNodes: number;
  maxText: number;
  rootSelector: string | null;
}): { elements: NodeSnapshotElement[]; truncated: boolean } {
  const IMPLICIT: Record<string, string> = {
    a: 'link',
    button: 'button',
    canvas: 'img',
    h1: 'heading',
    h2: 'heading',
    h3: 'heading',
    h4: 'heading',
    h5: 'heading',
    h6: 'heading',
    img: 'img',
    input: 'textbox',
    li: 'listitem',
    nav: 'navigation',
    select: 'combobox',
    textarea: 'textbox',
    ul: 'list',
    ol: 'list',
  };
  const SKIP = new Set([
    'script',
    'style',
    'link',
    'meta',
    'head',
    'title',
    'template',
  ]);
  const pathOf = (el: Element): string => {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node.parentElement) {
      const parent: Element = node.parentElement;
      const index = Array.prototype.indexOf.call(parent.children, node) + 1;
      parts.unshift(`${node.localName}:nth-child(${index})`);
      node = parent;
    }
    return parts.length ? `html > ${parts.join(' > ')}` : 'html';
  };
  const root = rootSelector
    ? document.querySelector(rootSelector)
    : (document.body ?? document.documentElement);
  const elements: NodeSnapshotElement[] = [];
  let truncated = false;
  const visit = (el: Element) => {
    if (SKIP.has(el.localName)) {
      return;
    }
    if (elements.length >= maxNodes) {
      truncated = true;
      return;
    }
    const input = el as HTMLInputElement;
    const role =
      el.getAttribute('role') ??
      (el.localName === 'input' &&
      ['checkbox', 'radio', 'button', 'submit'].includes(input.type)
        ? input.type === 'submit'
          ? 'button'
          : input.type
        : (IMPLICIT[el.localName] ?? 'generic'));
    const ownText = Array.from(el.childNodes)
      .filter((child) => child.nodeType === 3)
      .map((child) => (child.textContent ?? '').trim())
      .filter(Boolean)
      .join(' ');
    const name =
      el.getAttribute('aria-label') ??
      el.getAttribute('alt') ??
      el.getAttribute('title') ??
      (role === 'button' || role === 'link' ? ownText : '');
    const interesting =
      role !== 'generic' || ownText.length > 0 || el.id !== '';
    if (interesting) {
      elements.push({
        selector: pathOf(el),
        tag: el.localName,
        role,
        name: name.slice(0, maxText),
        text: ownText.slice(0, maxText),
        disabled: el.hasAttribute('disabled'),
        focused: document.activeElement === el,
        visible: !el.closest('[hidden]'),
        ...(role === 'checkbox' || role === 'radio'
          ? { checked: Boolean(input.checked) }
          : {}),
        ...(el.localName === 'option'
          ? { selected: Boolean((el as HTMLOptionElement).selected) }
          : {}),
      });
    }
    for (const child of Array.from(el.children)) {
      visit(child);
    }
  };
  if (root) {
    visit(root);
  }
  return { elements, truncated };
}

function resolveNodeLocator(locator: {
  name?: string;
  role?: string;
  testId?: string;
  text?: string;
}): string | null {
  const all = Array.from(document.querySelectorAll('*'));
  const textOf = (el: Element) => (el.textContent ?? '').trim();
  const match = all.find((el) => {
    if (
      locator.testId != null &&
      el.getAttribute('data-testid') !== locator.testId
    ) {
      return false;
    }
    if (locator.role != null) {
      const role =
        el.getAttribute('role') ??
        (
          {
            a: 'link',
            button: 'button',
            input: 'textbox',
            textarea: 'textbox',
            select: 'combobox',
            canvas: 'img',
            img: 'img',
          } as Record<string, string>
        )[el.localName];
      if (role !== locator.role) {
        return false;
      }
    }
    if (locator.name != null) {
      const name =
        el.getAttribute('aria-label') ??
        el.getAttribute('alt') ??
        el.getAttribute('title') ??
        textOf(el);
      if (!name.includes(locator.name)) {
        return false;
      }
    }
    if (locator.text != null && !textOf(el).includes(locator.text)) {
      return false;
    }
    return true;
  });
  if (!match) {
    return null;
  }
  const marker = `n${Math.random().toString(36).slice(2)}`;
  match.setAttribute('data-iwsdk-node-target', marker);
  return `[data-iwsdk-node-target="${marker}"]`;
}

function editElementValue({
  selector,
  mode,
  value,
}: {
  selector: string;
  mode: string;
  value: string;
}): boolean {
  const el = document.querySelector(selector) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | null;
  if (!el || !('value' in el)) {
    return false;
  }
  el.focus?.();
  const fire = (type: string) =>
    el.dispatchEvent(new Event(type, { bubbles: true }));
  if (mode === 'type') {
    for (const ch of value) {
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: ch, bubbles: true }),
      );
      el.value += ch;
      fire('input');
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
    }
  } else {
    el.value = mode === 'clear' ? '' : value;
    fire('input');
  }
  fire('change');
  return true;
}

function setElementChoice({
  selector,
  mode,
  values,
}: {
  selector: string;
  mode: string;
  values: string[];
}): boolean {
  const el = document.querySelector(selector) as
    | (HTMLInputElement & HTMLSelectElement)
    | null;
  if (!el) {
    return false;
  }
  if (mode === 'select') {
    if (el.localName !== 'select') {
      return false;
    }
    for (const option of Array.from(
      el.querySelectorAll('option'),
    ) as HTMLOptionElement[]) {
      option.selected =
        values.includes(option.value) ||
        values.includes((option.textContent ?? '').trim());
    }
  } else {
    if (!('checked' in el)) {
      return false;
    }
    const want = mode === 'check';
    if (el.checked !== want) {
      el.click();
    }
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}
