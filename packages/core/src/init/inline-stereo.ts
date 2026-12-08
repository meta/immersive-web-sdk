/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { signal } from '@preact/signals-core';
import {
  ArrayCamera,
  MathUtils,
  Matrix4,
  PerspectiveCamera,
  Vector3,
  Vector4,
  type Object3D,
  type WebGLRenderer,
  type WebXRManager,
} from '../runtime/index.js';

/** WebXR feature descriptor that asks an inline session for left and right views. */
export const INLINE_STEREO_FEATURE = 'inline-stereo';

/** About a second of frames without stereo views before falling back to mono. */
const MAX_FRAMES_WITHOUT_VIEWS = 60;

/** One view of the inline session, copied out of the XR frame that produced it. */
type InlineStereoView = {
  eye: XREye;
  /** WebGL viewport in canvas drawing-buffer pixels. */
  viewport: Vector4;
  projection: Matrix4;
  /** Eye pose relative to the viewer. */
  transform: Matrix4;
};

const leftEyePosition = new Vector3();
const rightEyePosition = new Vector3();

/**
 * Renders the browser (non-immersive) view of a world in stereo through a
 * WebXR `inline` session that has the `inline-stereo` feature, so a browser
 * that supports it (Meta Quest Browser with the WebXR experiments flag) shows
 * the canvas with depth inside its 2D panel.
 *
 * The world stays in browser mode while this runs: `world.session` is unset,
 * DOM pointer events, browser locomotion and screen-space UI behave as usual,
 * and `world.camera` stays under app control. Each frame the browser's views
 * are placed relative to `world.camera`, so the stereo pair keeps whatever
 * pose the app gives the camera. Immersive sessions take over rendering while
 * they run; the inline session stays open and stereo resumes when they end.
 *
 * Use it through {@link World.inlineStereo}; `xr: { inlineStereo: true }`
 * starts it once the world is ready.
 *
 * @category Runtime
 */
export class InlineStereoRenderer {
  /** True while frames are rendered in stereo. */
  readonly active = signal(false);

  private session: XRSession | undefined;
  private referenceSpace: XRReferenceSpace | undefined;
  private pendingStart: Promise<boolean> | undefined;
  /** Bumped by stop() and dispose() so the attempt they cancel gives up. */
  private generation = 0;
  /**
   * Counts immersive session starts and ends, to tell whether one overlapped
   * a request; a session can end before it starts.
   */
  private immersiveTransitions = 0;
  /** Set by {@link start} and cleared by {@link stop}: resume after an immersive session. */
  private wanted = false;
  private disposed = false;
  private views: InlineStereoView[] = [];
  private viewCount = 0;
  private framesWithoutViews = 0;
  /** Whether the current session has delivered stereo views at least once. */
  private receivedViews = false;
  /** Whether the current session was open while an immersive session ran. */
  private overlappedImmersive = false;
  /** Inline sessions to end once the immersive session that is presenting ends. */
  private readonly sessionsToEnd: XRSession[] = [];
  /** start() calls waiting for the immersive session that is presenting to end. */
  private readonly immersiveEndWaiters: Array<() => void> = [];
  private readonly eyeCameras: PerspectiveCamera[] = [];
  private readonly arrayCamera = new ArrayCamera();
  private readonly fullViewport = new Vector4();
  private appliedNear = NaN;
  private appliedFar = NaN;
  private appliedFov = NaN;
  private loggedUnavailable = false;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly camera: PerspectiveCamera,
    private readonly isEnabled: () => boolean = () => true,
  ) {
    // render() writes the union camera's world matrices directly
    this.arrayCamera.matrixAutoUpdate = false;
    this.arrayCamera.matrixWorldAutoUpdate = false;
    renderer.xr.addEventListener('sessionstart', this.onImmersiveStart);
    renderer.xr.addEventListener('sessionend', this.onImmersiveEnd);
  }

  /**
   * Request an inline session with `inline-stereo` and render through it.
   * Needs no user gesture. Resolves `false` when the browser does not offer
   * stereo inline sessions, in which case the world keeps rendering mono.
   * During an immersive session the request waits until that session ends.
   */
  start(): Promise<boolean> {
    this.wanted = true;
    if (this.session) {
      return Promise.resolve(true);
    }
    if (!this.pendingStart) {
      const attempt: Promise<boolean> = this.requestSession(
        this.generation,
      ).finally(() => {
        if (this.pendingStart === attempt) {
          this.pendingStart = undefined;
        }
      });
      this.pendingStart = attempt;
    }
    return this.pendingStart;
  }

  /**
   * Go back to mono rendering and end the inline session (once any immersive
   * session that is presenting has ended).
   */
  stop(): void {
    this.wanted = false;
    this.cancelStart();
    this.endSession();
  }

  /**
   * Distance in meters in front of `world.camera` at which the two views
   * line up (zero parallax), i.e. where the browser window's surface sits in
   * the scene: nearer content appears in front of the window, farther content
   * behind it. `undefined` while inline stereo is not active.
   */
  get convergenceDistance(): number | undefined {
    if (!this.active.value || this.viewCount < 2) {
      return undefined;
    }
    // An eye at x = e with a window at distance d has projection elements
    // m[0] = 2d / W and m[8] = -2e / W, so d = -e * m[0] / m[8].
    const view = this.views[0];
    const eyeX = view.transform.elements[12];
    const m0 = view.projection.elements[0];
    const m8 = view.projection.elements[8];
    const distance = (-eyeX * m0) / m8;
    return Number.isFinite(distance) && distance > 0 ? distance : undefined;
  }

  /**
   * Render `scene` through the inline session's views. Returns `false`, and
   * draws nothing, when inline stereo is not active or an immersive session
   * owns the renderer; the caller then renders mono as usual.
   * @internal
   */
  render(scene: Object3D): boolean {
    // isMultiview is a super-three addition missing from the three typings
    const xr = this.renderer.xr as WebXRManager & { isMultiview?: boolean };
    if (!this.active.value || xr.isPresenting || this.viewCount < 2) {
      return false;
    }

    const camera = this.camera;
    camera.updateWorldMatrix(true, false);

    const cameras = this.arrayCamera.cameras;
    cameras.length = 0;
    for (let i = 0; i < this.viewCount; i++) {
      const view = this.views[i];
      let eye = this.eyeCameras[i];
      if (!eye) {
        eye = new PerspectiveCamera();
        eye.matrixAutoUpdate = false;
        eye.matrixWorldAutoUpdate = false;
        eye.viewport = new Vector4();
        this.eyeCameras[i] = eye;
      }
      eye.matrixWorld.multiplyMatrices(camera.matrixWorld, view.transform);
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      eye.projectionMatrix.copy(view.projection);
      eye.projectionMatrixInverse.copy(view.projection).invert();
      eye.near = camera.near;
      eye.far = camera.far;
      eye.viewport!.copy(view.viewport);
      // Same as WebXRManager: layer 1 is left-eye only, layer 2 right-eye only.
      eye.layers.mask =
        view.eye === 'left'
          ? (camera.layers.mask | 0b110) & 0b011
          : view.eye === 'right'
            ? (camera.layers.mask | 0b110) & 0b101
            : camera.layers.mask;
      cameras.push(eye);
    }
    setProjectionFromUnion(this.arrayCamera, cameras[0], cameras[1]);
    this.arrayCamera.layers.mask = camera.layers.mask | 0b110;

    // WebXRManager leaves isMultiview set after an immersive multiview
    // session; the renderer would then draw only the first view.
    const multiview = xr.isMultiview;
    xr.isMultiview = false;
    try {
      this.renderer.render(scene, this.arrayCamera);
    } finally {
      xr.isMultiview = multiview;
      // ArrayCamera rendering leaves the GL viewport on the last view.
      this.renderer.setViewport(this.renderer.getViewport(this.fullViewport));
    }
    return true;
  }

  /** Stop and detach from the renderer. @internal */
  dispose(): void {
    this.disposed = true;
    this.wanted = false;
    this.cancelStart();
    const session = this.session;
    this.clearSession();
    session?.removeEventListener('end', this.onSessionEnd);
    for (const pending of [
      ...this.sessionsToEnd.splice(0),
      ...(session ? [session] : []),
    ]) {
      void endQuietly(pending);
    }
    this.renderer.xr.removeEventListener('sessionstart', this.onImmersiveStart);
    this.renderer.xr.removeEventListener('sessionend', this.onImmersiveEnd);
  }

  /**
   * Make the pending start() resolve false, now if it waits for an immersive
   * session to end; a later start() makes a new attempt.
   */
  private cancelStart(): void {
    this.generation++;
    this.pendingStart = undefined;
    this.releaseImmersiveEndWaiters();
  }

  private async requestSession(generation: number): Promise<boolean> {
    const cancelled = () => this.disposed || generation !== this.generation;
    const xr = globalThis.navigator?.xr;
    if (cancelled() || !this.isEnabled() || !xr?.requestSession) {
      return false;
    }
    for (;;) {
      // Another immersive session can start before a waiter wakes up.
      while (this.immersiveSessionActive()) {
        await new Promise<void>((resolve) => {
          this.immersiveEndWaiters.push(resolve);
        });
        if (cancelled()) {
          return false;
        }
      }

      const immersiveTransitions = this.immersiveTransitions;
      let session: XRSession;
      try {
        session = await xr.requestSession('inline', {
          requiredFeatures: [INLINE_STEREO_FEATURE],
        });
      } catch (error) {
        // Browsers without the feature reject the request (Quest Browser
        // without its WebXR experiments flag reports that user activation is
        // required).
        if (!this.loggedUnavailable) {
          this.loggedUnavailable = true;
          console.info(
            '[XR] inline-stereo is unavailable; rendering mono:',
            error,
          );
        }
        return false;
      }

      const enabledFeatures = (
        session as { enabledFeatures?: readonly string[] }
      ).enabledFeatures;
      if (
        cancelled() ||
        (enabledFeatures && !enabledFeatures.includes(INLINE_STEREO_FEATURE))
      ) {
        this.discard(session);
        return false;
      }

      // The browser can end the session while it is set up.
      let endedDuringSetup = false;
      const onEndDuringSetup = () => {
        endedDuringSetup = true;
      };
      session.addEventListener('end', onEndDuringSetup);
      let referenceSpace: XRReferenceSpace | undefined;
      try {
        const layer = new XRWebGLLayer(session, this.renderer.getContext());
        this.appliedNear = this.appliedFar = this.appliedFov = NaN;
        session.updateRenderState({
          baseLayer: layer,
          ...this.renderStateUpdate(),
        });
        referenceSpace = await session.requestReferenceSpace('viewer');
      } catch (error) {
        if (!endedDuringSetup) {
          console.error(
            '[XR] Failed to set up the inline-stereo session:',
            error,
          );
        }
      }
      session.removeEventListener('end', onEndDuringSetup);
      const overlappedImmersive =
        this.immersiveSessionActive() ||
        this.immersiveTransitions !== immersiveTransitions;
      if (endedDuringSetup) {
        // Ask again if an immersive session overlapped, which may be why the
        // browser ended it (the same rule as onSessionEnd); this start()
        // resolves with that attempt's result. Without an overlap, give up,
        // so a browser that ends every session cannot cause a loop.
        if (overlappedImmersive && !cancelled()) {
          continue;
        }
        return false;
      }
      if (referenceSpace === undefined || cancelled()) {
        this.discard(session);
        return false;
      }

      this.session = session;
      this.referenceSpace = referenceSpace;
      this.overlappedImmersive = overlappedImmersive;
      session.addEventListener('end', this.onSessionEnd);
      session.requestAnimationFrame(this.onSessionFrame);
      return true;
    }
  }

  /** Copy this frame's views; rendering happens in the world's render loop. */
  private onSessionFrame = (_time: number, frame: XRFrame): void => {
    const session = frame.session;
    if (session !== this.session) {
      return;
    }
    session.requestAnimationFrame(this.onSessionFrame);

    const update = this.renderStateUpdate();
    if (update) {
      session.updateRenderState(update);
    }

    const pose = this.referenceSpace
      ? frame.getViewerPose(this.referenceSpace)
      : undefined;
    const layer = session.renderState.baseLayer;
    if (!pose || !layer) {
      return;
    }
    if (pose.views.length < 2) {
      // Quest Browser reports no views on the first frame, before the base
      // layer applies; give up only if stereo views never arrive.
      if (
        !this.receivedViews &&
        !this.immersiveSessionActive() &&
        ++this.framesWithoutViews > MAX_FRAMES_WITHOUT_VIEWS
      ) {
        console.warn(
          '[XR] The inline-stereo session returned fewer than two views; rendering mono.',
        );
        this.stop();
      }
      return;
    }

    const viewports = pose.views.map((xrView) => layer.getViewport(xrView));
    if (viewports.some((viewport) => !viewport)) {
      return;
    }
    pose.views.forEach((xrView, i) => {
      const viewport = viewports[i]!;
      const view = (this.views[i] ??= {
        eye: xrView.eye,
        viewport: new Vector4(),
        projection: new Matrix4(),
        transform: new Matrix4(),
      });
      view.eye = xrView.eye;
      view.viewport.set(
        viewport.x,
        viewport.y,
        viewport.width,
        viewport.height,
      );
      view.projection.fromArray(xrView.projectionMatrix);
      view.transform.fromArray(xrView.transform.matrix);
    });
    this.viewCount = pose.views.length;
    this.receivedViews = true;
    if (!this.immersiveSessionActive()) {
      this.active.value = true;
    }
  };

  private onSessionEnd = (event: Event): void => {
    const session = (event as XRSessionEvent).session ?? this.session;
    session?.removeEventListener('end', this.onSessionEnd);
    if (session === this.session) {
      const retry = this.receivedViews || this.overlappedImmersive;
      this.clearSession();
      // The browser ended a session that was rendering or was open during an
      // immersive session: ask for a new one. Other sessions are not
      // retried, so a browser that ends every new session cannot cause a
      // request loop. (While an immersive session is active, onImmersiveEnd
      // asks once it ends.)
      if (retry) {
        setTimeout(() => this.restartIfWanted(), 0);
      }
    }
  };

  private onImmersiveStart = (): void => {
    // The immersive session renders from now on. The inline session stays
    // open (see discard()) and stereo resumes on its next frame afterwards.
    this.active.value = false;
    this.immersiveTransitions++;
    if (this.session) {
      this.overlappedImmersive = true;
    }
  };

  private onImmersiveEnd = (): void => {
    this.immersiveTransitions++;
    for (const session of this.sessionsToEnd.splice(0)) {
      void endQuietly(session);
    }
    // WebXRManager has restored the renderer's size by now; continue after the
    // current task so later 'sessionend' listeners see a settled state.
    setTimeout(() => {
      this.releaseImmersiveEndWaiters();
      // The browser may have ended the inline session meanwhile.
      this.restartIfWanted();
    }, 0);
  };

  private releaseImmersiveEndWaiters(): void {
    for (const resolve of this.immersiveEndWaiters.splice(0)) {
      resolve();
    }
  }

  private restartIfWanted(): void {
    if (
      this.wanted &&
      !this.disposed &&
      !this.session &&
      !this.immersiveSessionActive()
    ) {
      void this.start();
    }
  }

  /**
   * Whether the renderer holds an immersive session. WebXRManager sets its
   * session before it finishes setting it up, and only then sets
   * `isPresenting` and dispatches 'sessionstart'; it clears both before
   * 'sessionend'.
   */
  private immersiveSessionActive(): boolean {
    return this.renderer.xr.getSession() !== null;
  }

  private endSession(): void {
    const session = this.session;
    this.clearSession();
    if (session) {
      session.removeEventListener('end', this.onSessionEnd);
      this.discard(session);
    }
  }

  /**
   * End an inline session we no longer use. While an immersive session is
   * active this waits for it to end: ending an inline session then also ends
   * the immersive one in Meta Quest Browser 154. After dispose() nothing
   * waits for that, so the session ends right away.
   */
  private discard(session: XRSession): void {
    if (this.immersiveSessionActive() && !this.disposed) {
      this.sessionsToEnd.push(session);
    } else {
      void endQuietly(session);
    }
  }

  private clearSession(): void {
    this.session = undefined;
    this.referenceSpace = undefined;
    this.viewCount = 0;
    this.framesWithoutViews = 0;
    this.receivedViews = false;
    this.overlappedImmersive = false;
    this.active.value = false;
  }

  /**
   * Keep the inline projection in step with `world.camera`: the browser
   * builds each view's projection from `inlineVerticalFieldOfView` and the
   * canvas size, so matching the camera's field of view keeps the stereo
   * framing equal to the mono one. Returns `undefined` when nothing changed.
   */
  private renderStateUpdate(): XRRenderStateInit | undefined {
    const camera = this.camera;
    const fov =
      2 * Math.atan(Math.tan(MathUtils.degToRad(camera.fov) / 2) / camera.zoom);
    if (
      camera.near === this.appliedNear &&
      camera.far === this.appliedFar &&
      fov === this.appliedFov
    ) {
      return undefined;
    }
    this.appliedNear = camera.near;
    this.appliedFar = camera.far;
    this.appliedFov = fov;
    return {
      depthNear: camera.near,
      depthFar: camera.far,
      inlineVerticalFieldOfView: fov,
    };
  }
}

async function endQuietly(session: XRSession): Promise<void> {
  try {
    await session.end();
  } catch {}
}

/**
 * Give `camera` a pose and projection whose frustum contains both eye
 * frustums, for culling. Same construction as three's WebXRManager (which
 * keeps its version private): move back from the eyes until one symmetric
 * frustum covers both.
 */
function setProjectionFromUnion(
  camera: ArrayCamera,
  cameraL: PerspectiveCamera,
  cameraR: PerspectiveCamera,
): void {
  leftEyePosition.setFromMatrixPosition(cameraL.matrixWorld);
  rightEyePosition.setFromMatrixPosition(cameraR.matrixWorld);
  const ipd = leftEyePosition.distanceTo(rightEyePosition);

  const projL = cameraL.projectionMatrix.elements;
  const projR = cameraR.projectionMatrix.elements;
  const near = projL[14] / (projL[10] - 1);
  const far = projL[14] / (projL[10] + 1);
  const topFov = (projL[9] + 1) / projL[5];
  const bottomFov = (projL[9] - 1) / projL[5];
  const leftFov = (projL[8] - 1) / projL[0];
  const rightFov = (projR[8] + 1) / projR[0];
  const left = near * leftFov;
  const right = near * rightFov;

  const zOffset = ipd / (-leftFov + rightFov);
  const xOffset = zOffset * -leftFov;

  cameraL.matrixWorld.decompose(
    camera.position,
    camera.quaternion,
    camera.scale,
  );
  camera.translateX(xOffset);
  camera.translateZ(zOffset);
  camera.matrixWorld.compose(camera.position, camera.quaternion, camera.scale);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

  if (projL[10] === -1.0) {
    // Infinite far plane: the offset alone covers both eyes.
    camera.projectionMatrix.copy(cameraL.projectionMatrix);
    camera.projectionMatrixInverse.copy(cameraL.projectionMatrixInverse);
    return;
  }
  const near2 = near + zOffset;
  const far2 = far + zOffset;
  const left2 = left - xOffset;
  const right2 = right + (ipd - xOffset);
  const top2 = ((topFov * far) / far2) * near2;
  const bottom2 = ((bottomFov * far) / far2) * near2;
  camera.projectionMatrix.makePerspective(
    left2,
    right2,
    top2,
    bottom2,
    near2,
    far2,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
