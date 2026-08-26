'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  readFile,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { WsClientRoutesCommand } from '../../../src/routes/console/WsClientRoutesCommand.js';

test('ws:client-routes writes a browser-safe ESM manifest inside the app root', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-ws-client-routes-'));
  const manifest = {
    schemaVersion: 1,
    protocol: 'ws',
    fingerprint: 'abc',
    routes: [{
      name: 'ws.chat.message.send',
      direction: 'client-to-server',
      namespace: '/chat',
      event: 'message:send',
      ack: { mode: 'required', timeoutMs: 5_000 },
      maxPayloadBytes: 65_536,
      timeoutMs: null,
      parameters: [],
      metadata: {},
    }],
  };
  const app = {
    rootPath: root,
    resolve(key) {
      if (key === 'routes.manager' || key === 'routes') {
        return {
          ws: {
            clientManifest() {
              return manifest;
            },
          },
        };
      }
      return null;
    },
  };

  try {
    const command = new WsClientRoutesCommand(app);
    const result = await command.handle({
      format: 'esm',
      output: 'resources/assets/js/generated/ws-routes.js',
    });
    const source = await readFile(
      path.join(root, result.output),
      'utf8',
    );

    assert.equal(result.routes, 1);
    assert.match(source, /export default Object\.freeze/u);
    assert.doesNotMatch(source, /controller|middleware|source/u);
  } finally {
    await rm(root, {
      recursive: true,
      force: true,
    });
  }
});
