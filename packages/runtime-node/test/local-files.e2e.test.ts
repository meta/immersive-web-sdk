/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * What an app can still load on the Node runtime, on an installed example (opt-in, `test:dev-up`): Draco and KTX2
 * models, the controller and hand models, a file in public/, and data through a proxy the app's own vite.config.ts
 * has. None of it needs the internet, so the test also passes with the network off.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AGENT_UP,
  cliOf,
  failIfRequired,
  isolatedCopy,
  POKE_DIR,
  REPO,
  run,
  skipReason,
  stopApp,
} from './agent-time-e2e-harness.js';

const APP = path.resolve(process.env.IWSDK_NODE_E2E_APP ?? POKE_DIR);
const reason = await skipReason(APP);
failIfRequired('local files e2e', reason, []);
// The example's own models, which it takes from a CDN otherwise.
process.env.VITE_IWSDK_EXAMPLE_ASSET_BASE_URL ??= `/@fs${path.join(REPO, 'packages/example-assets/assets')}`;

/** The dev plugin's own copy. */
const sharp = reason
  ? null!
  : createRequire(
      fs.realpathSync(
        path.join(APP, 'node_modules/@iwsdk/vite-plugin-dev/package.json'),
      ),
    )('sharp');

/** Two sites in their own process (the CLI calls block this one): the proxy's target, and one it redirects to. */
const SITES = `
  const http = require('node:http');
  const { WebSocketServer } = require(process.argv[1]);
  let hits = 0;
  const elsewhere = http.createServer((_, res) => { hits++; res.end('{}'); }).listen(0, '127.0.0.1', () => {
    const api = http.createServer((req, res) => {
      if (req.url === '/api/hits') return res.end(String(hits));
      if (req.url === '/api/moved') {
        res.writeHead(302, { location: 'http://127.0.0.1:' + elsewhere.address().port + '/data.json' });
        return res.end();
      }
      if (req.url === '/api/green.png') {
        res.setHeader('content-type', 'image/png');
        return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADklEQVQImWNg+A+FMAYAQ84H+QDi4rkAAAAASUVORK5CYII=', 'base64'));
      }
      res.setHeader('content-type', 'application/json');
      res.end('{"weather":"sunny"}');
    });
    new WebSocketServer({ server: api }).on('connection', (socket) => socket.send('live'));
    api.listen(0, '127.0.0.1', () => console.log(api.address().port));
  });`;

/** Runs in the app: loads everything once and logs what came of it. */
const PROBE = `
import { AssetManager, type Mesh } from '@iwsdk/core';
const world = () => (globalThis as any).FRAMEWORK_MCP_RUNTIME?.world;
const mesh = async (url: string) => {
  const gltf = await AssetManager.loadGLTF(url);
  let found: Mesh | undefined;
  gltf.scene.traverse((node) => { if ((node as Mesh).isMesh) found = node as Mesh; });
  return found as any;
};
const outcome = (value: Promise<unknown>) => value.catch((error: Error) => error.name);
const timer = setInterval(async () => {
  if (!world()) return;
  clearInterval(timer);
  const results = {
    draco: await outcome(mesh('/models/red-box-draco.glb').then((m) => m.geometry.attributes.position.count)),
    ktx2: await outcome(mesh('/models/green-box-ktx2.glb').then((m) => [m.material.map.isCompressedTexture, m.material.map.image.width])),
    data: await outcome(fetch('/api/data.json').then((r) => r.json())),
    texture: await outcome(AssetManager.loadTexture('/api/green.png').then((t: any) => t.image.width)),
    live: await new Promise((resolve) => {
      const socket = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/live');
      socket.onmessage = (event) => resolve(event.data);
      socket.onerror = () => resolve('error');
    }),
    moved: await outcome(fetch('/api/moved')),
    hits: await fetch('/api/hits').then((r) => r.text()),
  };
  console.log('PROBE ' + JSON.stringify(results));
}, 100);
`;

describe.skipIf(reason != null)(
  `an app on the Node runtime loads local files${reason ? ` (skipped: ${reason})` : ''}`,
  () => {
    let app = '';
    let sites: ChildProcess;
    const iwsdk = (...args: string[]) => {
      const r = run(cliOf(app), app, args);
      expect(r.json, r.raw.slice(0, 2000)).not.toBeNull();
      return r;
    };
    const logs = (): Array<{ level: string; message: string }> =>
      iwsdk('browser', 'logs', '--input-json', '{"count":200}').json;

    beforeAll(async () => {
      app = isolatedCopy(APP);
      sites = spawn(
        process.execPath,
        ['-e', SITES, new URL(import.meta.resolve('ws')).pathname],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      );
      const port = await new Promise<string>((resolve) =>
        sites.stdout!.once('data', (data) => resolve(String(data).trim())),
      );
      fs.cpSync(
        path.join(import.meta.dirname, 'fixtures'),
        path.join(app, 'public/models'),
        { recursive: true },
      );
      fs.writeFileSync(path.join(app, 'src/probe.ts'), PROBE);
      fs.appendFileSync(
        path.join(app, 'src/index.ts'),
        "import './probe.js';\n",
      );
      const config = path.join(app, 'vite.config.ts');
      const source = fs.readFileSync(config, 'utf8');
      expect(source).toContain('server: {');
      fs.writeFileSync(
        config,
        source.replace(
          'server: {',
          `server: { proxy: { '/api': { target: 'http://127.0.0.1:${port}', changeOrigin: true, ws: true } },`,
        ),
      );
      const up = iwsdk(...AGENT_UP);
      expect(up.rc, up.raw.slice(0, 2000)).toBe(0);
    });
    afterAll(() => {
      sites?.kill();
      if (app) {
        stopApp(app, { remove: true });
      }
    });

    it('decodes Draco and KTX2, and uses the proxy the app configured; a redirect from it to another site is refused', () => {
      iwsdk('clock', 'advance', '3s');
      const line = logs().find(({ message }) =>
        message.startsWith('PROBE '),
      )?.message;
      expect(JSON.parse(line!.slice(6))).toEqual({
        draco: 24,
        ktx2: [true, 16],
        data: { weather: 'sunny' },
        texture: 2,
        live: 'live',
        moved: 'TypeError',
        hits: '0',
      });
    });

    it('draws the controllers and the hands, without a line about another site', async () => {
      iwsdk('xr', 'enter');
      /** The share of the picture that changes when both devices move from in front of the headset to below it. */
      const drawn = async (kind: string): Promise<number> => {
        const pictures: Buffer[] = [];
        for (const y of [1.55, -5]) {
          for (const [side, x] of [
            ['left', -0.12],
            ['right', 0.12],
          ] as const) {
            iwsdk(
              'xr',
              'set-transform',
              '--input-json',
              JSON.stringify({
                device: `${kind}-${side}`,
                position: { x, y, z: -0.35 },
              }),
            );
          }
          iwsdk('clock', 'advance', '1s');
          const shot = iwsdk('browser', 'screenshot').json;
          pictures.push(await sharp(shot.screenshotPath).raw().toBuffer());
        }
        const [near, away] = pictures as [Buffer, Buffer];
        let changed = 0;
        for (let i = 0; i < near.length; i++) {
          changed += Math.abs(near[i]! - away[i]!) > 24 ? 1 : 0;
        }
        return changed / near.length;
      };
      // 0.0002 without the models (the rays move too), 0.022 and 0.0035 with them.
      expect(await drawn('controller')).toBeGreaterThan(0.002);
      iwsdk('xr', 'set-input-mode', '--input-json', '{"mode":"hand"}');
      expect(await drawn('hand')).toBeGreaterThan(0.002);
      expect(
        logs().filter(({ message }) => /jsdelivr|unpkg/.test(message)),
      ).toEqual([]);
    });
  },
);
