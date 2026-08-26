'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createWsClientManifest,
  renderWsClientManifest,
} from '../../../src/routes/ws/WsClientManifest.js';

test('server route manifests are sanitized into deterministic browser contracts', () => {
  const routes = [
    {
      manifest() {
        return {
          protocol: 'ws',
          kind: 'event',
          name: 'ws.chat.message.send',
          matcher: {
            namespace: '/chat',
            event: 'message:send',
          },
          ack: {
            mode: 'required',
            timeoutMs: 5_000,
          },
          maxPayloadBytes: 65_536,
          controller: 'ChatController',
          action: 'send',
          source: '/private/routes/ws.js',
          middleware: ['secret-policy'],
          metadata: {
            publicVersion: 1,
            internalTenantRule: 'do-not-export',
          },
        };
      },
    },
    {
      manifest() {
        return {
          protocol: 'ws',
          kind: 'outbound',
          direction: 'server-to-client',
          name: 'ws.chat.message.new',
          matcher: {
            namespace: '/chat',
            event: 'message:new',
          },
          ack: {
            mode: 'none',
            timeoutMs: 5_000,
          },
          maxPayloadBytes: 65_536,
          metadata: {
            publicVersion: 1,
          },
        };
      },
    },
  ];

  const manifest = createWsClientManifest(routes, {
    metadataAllowlist: ['publicVersion'],
  });

  assert.equal(manifest.routes.length, 2);
  assert.match(manifest.fingerprint, /^[a-f0-9]{64}$/u);
  assert.equal(manifest.routes[0].controller, undefined);
  assert.equal(manifest.routes[0].source, undefined);
  assert.equal(manifest.routes[0].middleware, undefined);
  assert.deepEqual(manifest.routes[0].metadata, {
    publicVersion: 1,
  });

  const source = renderWsClientManifest(manifest, {
    format: 'esm',
  });

  assert.match(source, /export default Object\.freeze/u);
  assert.doesNotMatch(source, /ChatController|private\/routes|secret-policy/u);
});
