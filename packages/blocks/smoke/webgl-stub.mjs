/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// A do-nothing WebGL2 context (and a 2D context) good enough for three.js's
// WebGLRenderer to construct, compile "shaders" and "draw" without a GPU.
// Every create* call returns a fresh object, every status query succeeds,
// and program introspection reports zero active uniforms/attributes.

const GL = {
  NO_ERROR: 0,
  DEPTH_BUFFER_BIT: 0x100,
  STENCIL_BUFFER_BIT: 0x400,
  COLOR_BUFFER_BIT: 0x4000,
  VERSION: 0x1f02,
  VENDOR: 0x1f00,
  RENDERER: 0x1f01,
  SHADING_LANGUAGE_VERSION: 0x8b8c,
  SCISSOR_BOX: 0x0c10,
  VIEWPORT: 0x0ba2,
  COMPILE_STATUS: 0x8b81,
  LINK_STATUS: 0x8b82,
  ACTIVE_UNIFORMS: 0x8b86,
  ACTIVE_ATTRIBUTES: 0x8b89,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  MAX_TEXTURE_SIZE: 0x0d33,
  MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
  MAX_SAMPLES: 0x8d57,
  MAX_TEXTURE_IMAGE_UNITS: 0x8872,
  MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c,
  MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
  MAX_VERTEX_ATTRIBS: 0x8869,
  MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
  MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
  MAX_VARYING_VECTORS: 0x8dfc,
  MAX_UNIFORM_BUFFER_BINDINGS: 0x8a2f,
  MAX_RENDERBUFFER_SIZE: 0x84e8,
  MAX_DRAW_BUFFERS: 0x8824,
  MAX_COLOR_ATTACHMENTS: 0x8cdf,
  MAX_3D_TEXTURE_SIZE: 0x8073,
  MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
  ALIASED_LINE_WIDTH_RANGE: 0x846e,
  ALIASED_POINT_SIZE_RANGE: 0x846d,
  MAX_VIEWPORT_DIMS: 0x0d3a,
  CURRENT_PROGRAM: 0x8b8d,
  IMPLEMENTATION_COLOR_READ_FORMAT: 0x8b9b,
  IMPLEMENTATION_COLOR_READ_TYPE: 0x8b9a,
  RGBA: 0x1908,
  UNSIGNED_BYTE: 0x1401,
  FLOAT: 0x1406,
  TEXTURE_2D: 0x0de1,
  ARRAY_BUFFER: 0x8892,
  ELEMENT_ARRAY_BUFFER: 0x8893,
};

const BIG = new Set([
  GL.MAX_TEXTURE_SIZE,
  GL.MAX_CUBE_MAP_TEXTURE_SIZE,
  GL.MAX_RENDERBUFFER_SIZE,
  GL.MAX_3D_TEXTURE_SIZE,
]);

let nextEnum = 0x20000;
const enumCache = new Map();

export function createWebGL2Stub(canvas, attributes = {}) {
  const target = {
    canvas,
    drawingBufferWidth: canvas.width || 1,
    drawingBufferHeight: canvas.height || 1,
    drawingBufferColorSpace: 'srgb',
    unpackColorSpace: 'srgb',
    getContextAttributes: () => ({
      alpha: true,
      antialias: false,
      depth: true,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
      xrCompatible: true,
      ...attributes,
    }),
    isContextLost: () => false,
    getError: () => 0,
    getExtension: () => null,
    getSupportedExtensions: () => [],
    makeXRCompatible: () => Promise.resolve(),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (p) => {
      switch (p) {
        case GL.VERSION:
          return 'WebGL 2.0 (smoke stub)';
        case GL.SHADING_LANGUAGE_VERSION:
          return 'WebGL GLSL ES 3.00 (smoke stub)';
        case GL.VENDOR:
        case GL.RENDERER:
          return 'iwsdk-smoke';
        case GL.SCISSOR_BOX:
        case GL.VIEWPORT:
          return new Int32Array([0, 0, canvas.width || 1, canvas.height || 1]);
        case GL.MAX_VIEWPORT_DIMS:
          return new Int32Array([16384, 16384]);
        case GL.ALIASED_LINE_WIDTH_RANGE:
        case GL.ALIASED_POINT_SIZE_RANGE:
          return new Float32Array([1, 1]);
        case GL.CURRENT_PROGRAM:
          return null;
        case GL.IMPLEMENTATION_COLOR_READ_FORMAT:
          return GL.RGBA;
        case GL.IMPLEMENTATION_COLOR_READ_TYPE:
          return GL.UNSIGNED_BYTE;
        default:
          return BIG.has(p) ? 4096 : 16;
      }
    },
    getShaderParameter: () => true,
    getProgramParameter: (_prog, p) =>
      p === GL.ACTIVE_UNIFORMS || p === GL.ACTIVE_ATTRIBUTES ? 0 : true,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getShaderSource: () => '',
    getActiveUniform: () => null,
    getActiveAttrib: () => null,
    getUniformLocation: () => ({}),
    getAttribLocation: () => -1,
    getUniformBlockIndex: () => 0,
    getActiveUniformBlockParameter: () => 0,
    checkFramebufferStatus: () => GL.FRAMEBUFFER_COMPLETE,
    fenceSync: () => ({}),
    clientWaitSync: () => 0x911a, // ALREADY_SIGNALED
    getSyncParameter: () => 0x9119, // SIGNALED
    getQueryParameter: () => 0,
    getBufferSubData: () => {},
    readPixels: () => {},
    isEnabled: () => false,
  };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (typeof prop !== 'string') return undefined;
      if (prop in GL) return GL[prop];
      if (/^[A-Z0-9_]+$/.test(prop)) {
        // Unknown GL enum: give it a stable unique value.
        if (!enumCache.has(prop)) enumCache.set(prop, nextEnum++);
        return enumCache.get(prop);
      }
      if (prop.startsWith('create')) return () => ({ __smoke: prop });
      if (prop.startsWith('is')) return () => true;
      // Every other method (bind*, uniform*, draw*, tex*, ...) is a no-op.
      const fn = () => undefined;
      t[prop] = fn;
      return fn;
    },
  });
}

export function create2DStub(canvas) {
  const target = {
    canvas,
    measureText: (text) => ({
      width: String(text).length * 6,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 2,
      fontBoundingBoxAscent: 8,
      fontBoundingBoxDescent: 2,
    }),
    getImageData: (_x, _y, w = 1, h = 1) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
    }),
    createImageData: (w = 1, h = 1) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
    }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (typeof prop !== 'string') return undefined;
      const fn = () => undefined;
      t[prop] = fn;
      return fn;
    },
    set(t, prop, value) {
      t[prop] = value;
      return true;
    },
  });
}
