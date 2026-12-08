/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INLINE_STEREO_FEATURE,
  InlineStereoRenderer,
} from '../../src/init/inline-stereo.js';
import { extractConfiguration } from '../../src/init/world-initializer.js';
import {
  ArrayCamera,
  EventDispatcher,
  Frustum,
  Matrix4,
  Object3D,
  PerspectiveCamera,
  Vector3,
  Vector4,
} from '../../src/runtime/index.js';

// The runtime barrel reaches modules that touch `document` at load time.
vi.hoisted(() => {
  (globalThis as any).document = {
    createElement: () => ({
      getContext: () => ({
        arc: () => {},
        beginPath: () => {},
        clearRect: () => {},
        fill: () => {},
        fillStyle: '',
        lineWidth: 0,
        stroke: () => {},
        strokeStyle: '',
      }),
      height: 0,
      width: 0,
    }),
  };
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// What Quest Browser 154 reports for a 1280x670 canvas, 90° inline FOV,
// depthNear 0.05 and depthFar 100: side-by-side halves, eyes 64 mm apart,
// off-axis frustums that converge 1 m in front of the viewer.
const LEFT_PROJECTION = [
  0.5234, 0, 0, 0, 0, 1, 0, 0, 0.0167, 0, -1.001, -1, 0, 0, -0.1001, 0,
];
const RIGHT_PROJECTION = [
  0.5234, 0, 0, 0, 0, 1, 0, 0, -0.0167, 0, -1.001, -1, 0, 0, -0.1001, 0,
];

function translation(x: number) {
  return new Matrix4().makeTranslation(x, 0, 0).toArray();
}

function createXRView(eye: XREye, x: number, projection: number[]) {
  return {
    eye,
    projectionMatrix: Float32Array.from(projection),
    transform: { matrix: Float32Array.from(translation(x)) },
  };
}

const STEREO_VIEWS = [
  createXRView('left', -0.032, LEFT_PROJECTION),
  createXRView('right', 0.032, RIGHT_PROJECTION),
];

const VIEWPORTS = new Map<string, XRViewport>([
  ['left', { x: 0, y: 0, width: 640, height: 670 } as XRViewport],
  ['right', { x: 640, y: 0, width: 640, height: 670 } as XRViewport],
]);

function createSession(enabledFeatures = ['viewer', INLINE_STEREO_FEATURE]) {
  const session = new EventTarget() as EventTarget & Record<string, any>;
  const frameCallbacks: XRFrameRequestCallback[] = [];
  session.enabledFeatures = enabledFeatures;
  session.renderState = { baseLayer: null };
  session.updateRenderState = vi.fn((state: XRRenderStateInit) => {
    if (state.baseLayer) {
      session.renderState.baseLayer = state.baseLayer;
    }
  });
  session.requestReferenceSpace = vi.fn().mockResolvedValue({ type: 'viewer' });
  session.requestAnimationFrame = vi.fn((cb: XRFrameRequestCallback) => {
    frameCallbacks.push(cb);
    return frameCallbacks.length;
  });
  session.end = vi.fn(async () => {
    session.dispatchEvent(
      Object.assign(new Event('end'), { session: session as unknown }),
    );
  });
  /** Run the pending XR animation frame callbacks with `views`. */
  session.runFrame = (views: unknown[] = STEREO_VIEWS) => {
    const callbacks = frameCallbacks.splice(0);
    const frame = {
      session,
      getViewerPose: () => ({ views }),
    } as unknown as XRFrame;
    for (const cb of callbacks) {
      cb(0, frame);
    }
  };
  return session as unknown as XRSession & {
    runFrame: (views?: unknown[]) => void;
    end: ReturnType<typeof vi.fn>;
    updateRenderState: ReturnType<typeof vi.fn>;
  };
}

function createRenderer() {
  const xr = Object.assign(new EventDispatcher(), {
    isPresenting: false,
    isMultiview: true,
    // An immersive session WebXRManager is still setting up, before it sets
    // isPresenting and dispatches 'sessionstart'.
    session: null as object | null,
    getSession(): object | null {
      return xr.session ?? (xr.isPresenting ? {} : null);
    },
  });
  const renderCalls: Array<{
    camera: ArrayCamera;
    isMultiview: boolean;
    eyes: Array<{
      matrixWorld: Matrix4;
      projection: Matrix4;
      viewport: Vector4;
      layers: number;
    }>;
    union: { matrixWorld: Matrix4; projection: Matrix4; layers: number };
  }> = [];
  const renderer = {
    xr,
    getContext: () => ({}) as WebGL2RenderingContext,
    render: vi.fn((_scene: Object3D, camera: ArrayCamera) => {
      renderCalls.push({
        camera,
        isMultiview: xr.isMultiview,
        eyes: camera.cameras.map((eye) => ({
          matrixWorld: eye.matrixWorld.clone(),
          projection: eye.projectionMatrix.clone(),
          viewport: eye.viewport!.clone(),
          layers: eye.layers.mask,
        })),
        union: {
          matrixWorld: camera.matrixWorld.clone(),
          projection: camera.projectionMatrix.clone(),
          layers: camera.layers.mask,
        },
      });
    }),
    getViewport: vi.fn((target: Vector4) => target.set(0, 0, 1280, 670)),
    setViewport: vi.fn(),
  };
  return { renderer, renderCalls };
}

describe('InlineStereoRenderer', () => {
  let savedNavigator: PropertyDescriptor | undefined;
  let consoleInfo: ReturnType<typeof vi.spyOn>;
  let consoleWarn: ReturnType<typeof vi.spyOn>;
  // Disposed after each test so a pending restart cannot reach the next
  // test's navigator.xr.
  const created: InlineStereoRenderer[] = [];

  beforeEach(() => {
    savedNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
    consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    (globalThis as any).XRWebGLLayer = class {
      constructor(
        public session: XRSession,
        public context: unknown,
      ) {}
      getViewport(view: XRView) {
        return VIEWPORTS.get(view.eye);
      }
    };
  });

  afterEach(() => {
    for (const stereo of created.splice(0)) {
      stereo.dispose();
    }
    if (savedNavigator) {
      Object.defineProperty(globalThis, 'navigator', savedNavigator);
    } else {
      delete (globalThis as any).navigator;
    }
    delete (globalThis as any).XRWebGLLayer;
    consoleInfo.mockRestore();
    consoleWarn.mockRestore();
  });

  function setup(requestSession: ReturnType<typeof vi.fn>) {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { xr: { requestSession } },
    });
    const { renderer, renderCalls } = createRenderer();
    const camera = new PerspectiveCamera(50, 1280 / 670, 0.1, 200);
    camera.position.set(0, 1.7, 2);
    const player = new Object3D();
    player.position.set(1, 0, 0);
    player.add(camera);
    const stereo = new InlineStereoRenderer(renderer as any, camera);
    created.push(stereo);
    return { stereo, renderer, renderCalls, camera };
  }

  it('requests an inline session with inline-stereo and matches the camera projection', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo } = setup(requestSession);

    await expect(stereo.start()).resolves.toBe(true);

    expect(requestSession).toHaveBeenCalledWith('inline', {
      requiredFeatures: [INLINE_STEREO_FEATURE],
    });
    expect(session.requestReferenceSpace).toHaveBeenCalledWith('viewer');
    const state = session.updateRenderState.mock.calls[0][0];
    expect(state.baseLayer).toBeInstanceOf((globalThis as any).XRWebGLLayer);
    expect(state.depthNear).toBe(0.1);
    expect(state.depthFar).toBe(200);
    expect(state.inlineVerticalFieldOfView).toBeCloseTo((50 * Math.PI) / 180);
    // Not stereo until the first frame delivers views.
    expect(stereo.active.value).toBe(false);
  });

  it('renders mono when the browser rejects inline-stereo', async () => {
    const error = new DOMException(
      'The requested session requires user activation.',
      'SecurityError',
    );
    const { stereo, renderer } = setup(vi.fn().mockRejectedValue(error));

    await expect(stereo.start()).resolves.toBe(false);
    await expect(stereo.start()).resolves.toBe(false);

    expect(stereo.active.value).toBe(false);
    expect(stereo.render(new Object3D())).toBe(false);
    expect(renderer.render).not.toHaveBeenCalled();
    // Logged once, not on every attempt.
    expect(consoleInfo).toHaveBeenCalledTimes(1);
  });

  it('ends a granted session that lacks the inline-stereo feature', async () => {
    const session = createSession(['viewer']);
    const { stereo } = setup(vi.fn().mockResolvedValue(session));

    await expect(stereo.start()).resolves.toBe(false);
    expect(session.end).toHaveBeenCalled();
  });

  it('places the browser views relative to world.camera', async () => {
    const session = createSession();
    const { stereo, renderer, renderCalls, camera } = setup(
      vi.fn().mockResolvedValue(session),
    );
    expect(stereo.convergenceDistance).toBeUndefined();
    await stereo.start();
    session.runFrame();
    expect(stereo.active.value).toBe(true);
    // Quest Browser's frustums converge 1 m in front of the viewer.
    expect(stereo.convergenceDistance).toBeCloseTo(1, 1);

    const scene = new Object3D();
    expect(stereo.render(scene)).toBe(true);
    expect(renderer.render).toHaveBeenCalledTimes(1);

    const [call] = renderCalls;
    camera.updateWorldMatrix(true, false);
    const [left, right] = call.eyes;
    const leftPosition = new Vector3().setFromMatrixPosition(left.matrixWorld);
    const rightPosition = new Vector3().setFromMatrixPosition(
      right.matrixWorld,
    );
    // Player at x=1, camera at (0, 1.7, 2) under it, eyes 32 mm to each side.
    expect(leftPosition.toArray()).toEqual([
      expect.closeTo(0.968),
      expect.closeTo(1.7),
      expect.closeTo(2),
    ]);
    expect(rightPosition.toArray()).toEqual([
      expect.closeTo(1.032),
      expect.closeTo(1.7),
      expect.closeTo(2),
    ]);
    expect(left.projection.toArray()).toEqual(
      LEFT_PROJECTION.map((v) => expect.closeTo(v)),
    );
    expect(left.viewport.toArray()).toEqual([0, 0, 640, 670]);
    expect(right.viewport.toArray()).toEqual([640, 0, 640, 670]);
    // WebXRManager's per-eye layers: layer 1 left only, layer 2 right only.
    expect(left.layers).toBe(0b011);
    expect(right.layers).toBe(0b101);
    expect(call.union.layers).toBe(0b111);

    // The union frustum used for culling contains points both eyes can see.
    const union = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(
        call.union.projection,
        call.union.matrixWorld.clone().invert(),
      ),
    );
    for (const eye of [left, right]) {
      const eyeFrustum = new Frustum().setFromProjectionMatrix(
        new Matrix4().multiplyMatrices(
          eye.projection,
          eye.matrixWorld.clone().invert(),
        ),
      );
      for (const [x, y] of [
        [-1.8, -0.9],
        [1.8, 0.9],
        [0, 0],
      ]) {
        const point = new Vector3(x, y, -1).applyMatrix4(camera.matrixWorld);
        if (eyeFrustum.containsPoint(point)) {
          expect(union.containsPoint(point)).toBe(true);
        }
      }
    }

    // Multiview left over from an immersive session is off while drawing and
    // restored after; the full canvas viewport is restored too.
    expect(call.isMultiview).toBe(false);
    expect(renderer.xr.isMultiview).toBe(true);
    expect(renderer.setViewport).toHaveBeenCalledWith(
      new Vector4(0, 0, 1280, 670),
    );
  });

  it('keeps the inline projection in step with camera changes', async () => {
    const session = createSession();
    const { stereo, camera } = setup(vi.fn().mockResolvedValue(session));
    await stereo.start();
    session.runFrame();
    expect(session.updateRenderState).toHaveBeenCalledTimes(1);

    camera.fov = 70;
    camera.zoom = 2;
    session.runFrame();
    expect(session.updateRenderState).toHaveBeenCalledTimes(2);
    const state = session.updateRenderState.mock.calls[1][0];
    expect(state.inlineVerticalFieldOfView).toBeCloseTo(
      2 * Math.atan(Math.tan((70 * Math.PI) / 360) / 2),
    );

    session.runFrame();
    expect(session.updateRenderState).toHaveBeenCalledTimes(2);
  });

  it('stop() ends the session and returns to mono', async () => {
    const session = createSession();
    const { stereo } = setup(vi.fn().mockResolvedValue(session));
    await stereo.start();
    session.runFrame();

    stereo.stop();

    expect(session.end).toHaveBeenCalled();
    expect(stereo.active.value).toBe(false);
    expect(stereo.render(new Object3D())).toBe(false);
  });

  it('waits through the empty first frame Quest Browser reports', async () => {
    const session = createSession();
    const { stereo } = setup(vi.fn().mockResolvedValue(session));
    await stereo.start();

    session.runFrame([]);
    expect(stereo.active.value).toBe(false);
    expect(session.end).not.toHaveBeenCalled();

    session.runFrame();
    expect(stereo.active.value).toBe(true);
  });

  it('falls back to mono when stereo views never arrive', async () => {
    const session = createSession();
    const { stereo } = setup(vi.fn().mockResolvedValue(session));
    await stereo.start();

    for (let i = 0; i < 61; i++) {
      session.runFrame([createXRView('none', 0, LEFT_PROJECTION)]);
    }

    expect(stereo.active.value).toBe(false);
    expect(session.end).toHaveBeenCalled();
    expect(consoleWarn).toHaveBeenCalledTimes(1);
  });

  it('yields to an immersive session without ending the inline one', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    session.runFrame();
    expect(stereo.active.value).toBe(true);

    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    // Ending the inline session would end the immersive one in Quest Browser.
    expect(session.end).not.toHaveBeenCalled();
    expect(stereo.active.value).toBe(false);
    expect(stereo.render(new Object3D())).toBe(false);
    // Inline frames that still arrive meanwhile do not switch stereo back on.
    session.runFrame([]);
    session.runFrame();
    expect(stereo.active.value).toBe(false);

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await flush();
    session.runFrame();
    expect(stereo.active.value).toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(1);
  });

  it('defers stop() during an immersive session until it ends', async () => {
    const session = createSession();
    const { stereo, renderer } = setup(vi.fn().mockResolvedValue(session));
    await stereo.start();
    session.runFrame();
    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);

    stereo.stop();
    expect(session.end).not.toHaveBeenCalled();

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    expect(session.end).toHaveBeenCalled();
    expect(stereo.active.value).toBe(false);
  });

  it('starts a new inline session after an immersive one when the browser ended it', async () => {
    const first = createSession();
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    first.runFrame();

    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    await first.end();
    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await flush();
    await flush();

    expect(requestSession).toHaveBeenCalledTimes(2);
    second.runFrame();
    expect(stereo.active.value).toBe(true);
  });

  it('starts a new inline session when the browser ends it after an immersive session', async () => {
    const first = createSession();
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    first.runFrame();

    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await flush();
    await first.end();
    await flush();
    await flush();

    expect(requestSession).toHaveBeenCalledTimes(2);
    second.runFrame();
    expect(stereo.active.value).toBe(true);
  });

  it('retries an inline session that was open during an immersive session before it rendered', async () => {
    const first = createSession();
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    first.runFrame([]);

    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await flush();
    await first.end();
    await flush();
    await flush();

    expect(requestSession).toHaveBeenCalledTimes(2);
    second.runFrame();
    expect(stereo.active.value).toBe(true);
  });

  it('does not retry an inline session the browser ended before it rendered', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo } = setup(requestSession);
    await stereo.start();

    await session.end();
    await flush();

    expect(requestSession).toHaveBeenCalledTimes(1);
    expect(stereo.active.value).toBe(false);
  });

  it('waits for an immersive session to end before requesting a session', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo, renderer } = setup(requestSession);
    renderer.xr.isPresenting = true;

    const started = stereo.start();
    await flush();
    expect(requestSession).not.toHaveBeenCalled();

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await expect(started).resolves.toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(1);
    session.runFrame();
    expect(stereo.active.value).toBe(true);
  });

  it('settles a start() waiting for an immersive session when stopped or disposed', async () => {
    const requestSession = vi.fn();
    const { stereo, renderer } = setup(requestSession);
    renderer.xr.isPresenting = true;

    // Both settle while the immersive session is still running.
    const stopped = stereo.start();
    stereo.stop();
    await expect(stopped).resolves.toBe(false);

    const disposed = stereo.start();
    stereo.dispose();
    await expect(disposed).resolves.toBe(false);
    expect(requestSession).not.toHaveBeenCalled();
  });

  it('keeps waiting when start() follows stop() during an immersive session', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo, renderer } = setup(requestSession);
    renderer.xr.isPresenting = true;
    void stereo.start();
    stereo.stop();

    const restarted = stereo.start();
    await flush();
    expect(requestSession).not.toHaveBeenCalled();

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await expect(restarted).resolves.toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(1);
  });

  it('makes a new attempt when start() follows a stop() that is still settling', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo, renderer } = setup(requestSession);
    renderer.xr.isPresenting = true;
    const stopped = stereo.start();
    stereo.stop();
    await Promise.resolve();

    const restarted = stereo.start();
    expect(restarted).not.toBe(stopped);
    await expect(stopped).resolves.toBe(false);

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await expect(restarted).resolves.toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(1);
  });

  it('retries a session the browser ends during setup around an immersive session', async () => {
    const first = createSession();
    let grantSpace!: (space: unknown) => void;
    (first as any).requestReferenceSpace = vi.fn(
      () =>
        new Promise((resolve) => {
          grantSpace = resolve;
        }),
    );
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    const started = stereo.start();
    await flush();

    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await first.end();
    grantSpace({ type: 'viewer' });
    // The same start() resolves with the retry's result.
    await expect(started).resolves.toBe(true);
    await flush();

    expect(first.requestAnimationFrame).not.toHaveBeenCalled();
    expect(requestSession).toHaveBeenCalledTimes(2);
    second.runFrame();
    expect(stereo.active.value).toBe(true);
  });

  it('does not adopt or retry a session the browser ends during setup', async () => {
    const session = createSession();
    let grantSpace!: (space: unknown) => void;
    (session as any).requestReferenceSpace = vi.fn(
      () =>
        new Promise((resolve) => {
          grantSpace = resolve;
        }),
    );
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo } = setup(requestSession);
    const started = stereo.start();
    await flush();

    await session.end();
    grantSpace({ type: 'viewer' });
    await expect(started).resolves.toBe(false);
    await flush();

    expect(session.requestAnimationFrame).not.toHaveBeenCalled();
    expect(requestSession).toHaveBeenCalledTimes(1);
  });

  it('treats an immersive session that is still being set up as active', async () => {
    const first = createSession();
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    first.runFrame();

    renderer.xr.session = {};
    stereo.stop();
    // Ending the inline session now would end the immersive one in Quest
    // Browser.
    expect(first.end).not.toHaveBeenCalled();
    const restarted = stereo.start();
    await flush();
    expect(requestSession).toHaveBeenCalledTimes(1);

    renderer.xr.session = null;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    expect(first.end).toHaveBeenCalled();
    await expect(restarted).resolves.toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(2);
  });

  it('retries a session the browser ends while an immersive session is being set up', async () => {
    const first = createSession();
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    first.runFrame([]);

    renderer.xr.session = {};
    await first.end();
    renderer.xr.session = null;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await flush();
    await flush();

    expect(requestSession).toHaveBeenCalledTimes(2);
  });

  it('counts an immersive session that ends before it started as overlapping setup', async () => {
    const first = createSession();
    let grantSpace!: (space: unknown) => void;
    (first as any).requestReferenceSpace = vi.fn(
      () =>
        new Promise((resolve) => {
          grantSpace = resolve;
        }),
    );
    const second = createSession();
    const requestSession = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { stereo, renderer } = setup(requestSession);
    const started = stereo.start();
    await flush();

    // Set up and ended without 'sessionstart', as when its setup fails.
    renderer.xr.session = {};
    renderer.xr.session = null;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await first.end();
    grantSpace({ type: 'viewer' });

    await expect(started).resolves.toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(2);
  });

  it('keeps waiting when another immersive session starts right after one ends', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo, renderer } = setup(requestSession);
    renderer.xr.isPresenting = true;
    const started = stereo.start();

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    await flush();
    await flush();
    expect(requestSession).not.toHaveBeenCalled();

    renderer.xr.isPresenting = false;
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await expect(started).resolves.toBe(true);
    expect(requestSession).toHaveBeenCalledTimes(1);
  });

  it('ends an inline session granted after dispose() during an immersive session', async () => {
    const session = createSession();
    let grant!: (value: XRSession) => void;
    const requestSession = vi.fn(
      () =>
        new Promise<XRSession>((resolve) => {
          grant = resolve;
        }),
    );
    const { stereo, renderer } = setup(requestSession);
    const started = stereo.start();
    renderer.xr.isPresenting = true;
    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);

    stereo.dispose();
    grant(session);

    await expect(started).resolves.toBe(false);
    expect(session.end).toHaveBeenCalled();
  });

  it('does not resume after an immersive session once stopped', async () => {
    const session = createSession();
    const requestSession = vi.fn().mockResolvedValue(session);
    const { stereo, renderer } = setup(requestSession);
    await stereo.start();
    stereo.stop();

    renderer.xr.dispatchEvent({ type: 'sessionstart' } as any);
    renderer.xr.dispatchEvent({ type: 'sessionend' } as any);
    await flush();

    expect(requestSession).toHaveBeenCalledTimes(1);
  });

  it('does not request a session while disabled or without navigator.xr', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {},
    });
    const { renderer } = createRenderer();
    const camera = new PerspectiveCamera();
    await expect(
      new InlineStereoRenderer(renderer as any, camera).start(),
    ).resolves.toBe(false);

    const requestSession = vi.fn();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { xr: { requestSession } },
    });
    await expect(
      new InlineStereoRenderer(renderer as any, camera, () => false).start(),
    ).resolves.toBe(false);
    expect(requestSession).not.toHaveBeenCalled();
  });
});

describe('inlineStereo world option', () => {
  it('defaults to off and reads xr.inlineStereo', () => {
    expect(extractConfiguration({}).xr.inlineStereo).toBe(false);
    expect(
      extractConfiguration({ xr: { inlineStereo: true } }).xr.inlineStereo,
    ).toBe(true);
  });
});
