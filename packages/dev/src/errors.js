/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** A failure the preview answers itself: `{ ok: false, summary, error: { code, message, next?, … } }`, exit 1. */
export class PreviewError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.code = code;
    this.details = details;
    this.exitCode = 1;
  }

  toJSON() {
    const { next, ...details } = this.details;
    return {
      ok: false,
      summary: `${this.message}${next?.length ? ` Next: ${next[0]}` : ''}`,
      error: {
        code: this.code,
        message: this.message,
        ...(next ? { next } : {}),
        ...(Object.keys(details).length ? { details } : {}),
      },
    };
  }
}
