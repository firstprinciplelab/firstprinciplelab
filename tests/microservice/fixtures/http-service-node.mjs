'use strict';

import http from 'node:http';
import { appendFile } from 'node:fs/promises';
import {
  ContractRegistry,
  EnvelopeSigner,
  MemoryIdempotencyStore,
  MemoryInbox,
  ServiceDispatcher,
  ServiceTrustStore,
  defineService,
  resolveMicroserviceCompatibilityProfile,
} from '../../../src/microservice/index.js';

const nodeName = process.env.RAWNODE_TEST_NODE || `node-${process.pid}`;
const mode = process.env.RAWNODE_TEST_MODE || 'healthy';
const sideEffectFile = process.env.RAWNODE_TEST_SIDE_EFFECT || null;
const keyId = 'multi-node-test-v1';
const key = process.env.RAWNODE_TEST_KEY || '0123456789abcdef0123456789abcdef';
const profile = resolveMicroserviceCompatibilityProfile('enterprise');

const definition = defineService('remote-service', {
  version: '1.0.0',
  operations: {
    find: {
      kind: 'query',
      version: '1.0.0',
      delivery: 'request-ack',
      transports: ['http'],
      retry: { enabled: true, maxAttempts: 2 },
    },
    mutate: {
      kind: 'command',
      version: '1.0.0',
      idempotent: false,
      delivery: 'at-most-once',
      idempotency: { required: false },
      transports: ['http'],
      retry: { enabled: true, maxAttempts: 2 },
    },
  },
});

const contracts = new ContractRegistry();
contracts.register(definition);
const trust = new ServiceTrustStore({ [keyId]: { secret: key } }, { minimumBytes: 32 });
const signer = new EnvelopeSigner({
  keyId,
  key,
  trust,
  minimumKeyBytes: 32,
  requireSignatures: true,
});
const dispatcher = new ServiceDispatcher({
  contracts,
  profile,
  signer,
  inbox: new MemoryInbox({ ttlMs: 60_000 }),
  idempotency: new MemoryIdempotencyStore({ ttlMs: 60_000 }),
  maxPayloadBytes: 1024 * 1024,
  maxResponseBytes: 1024 * 1024,
});
dispatcher.register(definition, {
  async find(payload, context) {
    return {
      node: nodeName,
      payload,
      messageId: context.envelope.id,
      attemptId: context.envelope.attemptId,
    };
  },
  async mutate(payload, context) {
    if (sideEffectFile) {
      await appendFile(
        sideEffectFile,
        `${JSON.stringify({ node: nodeName, messageId: context.envelope.id, payload })}\n`,
      );
    }
    return { node: nodeName, accepted: true };
  },
});

let requests = 0;
const server = http.createServer(async (req, res) => {
  requests++;
  let envelope = null;
  try {
    envelope = await readEnvelope(req);

    if (mode === 'drop-after-side-effect' && envelope.operation === 'mutate') {
      if (sideEffectFile) {
        await appendFile(
          sideEffectFile,
          `${JSON.stringify({ node: nodeName, messageId: envelope.id, payload: envelope.payload })}\n`,
        );
      }
      // The request body has been accepted and the side effect is durable, but
      // the acknowledgement is deliberately lost.
      req.socket.destroy();
      return;
    }

    const value = await dispatcher.dispatch(envelope, { transport: 'http' });
    writeJson(res, 200, {
      ok: true,
      delivery: 'acknowledged',
      value,
      messageId: envelope.id,
      attemptId: envelope.attemptId,
    });
  } catch (error) {
    if (res.destroyed || req.socket.destroyed) return;
    writeJson(res, Number(error?.status) || 500, {
      ok: false,
      delivery: error?.delivery || 'serverRejected',
      messageId: envelope?.id || null,
      attemptId: envelope?.attemptId || null,
      error: {
        code: error?.code || 'ERROR',
        message: error?.message || String(error),
        retryable: error?.retryable === true,
      },
    });
  }
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  process.send?.({ type: 'ready', node: nodeName, port: address.port, contractHash: definition.contractHash });
});

process.on('message', async (message) => {
  if (message?.type === 'snapshot') process.send?.({ type: 'snapshot', node: nodeName, requests });
  if (message?.type === 'close') await close();
});
process.on('SIGTERM', close);
process.on('SIGINT', close);

async function close() {
  await new Promise((resolve) => server.close(resolve));
  await dispatcher.idempotency?.close?.();
  await dispatcher.inbox?.close?.();
  process.exit(0);
}

function readEnvelope(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > 1024 * 1024) {
        reject(Object.assign(new Error('request too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.once('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (cause) { reject(Object.assign(new Error('invalid json'), { cause, status: 400 })); }
    });
    req.once('error', reject);
  });
}

function writeJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    connection: 'keep-alive',
  });
  res.end(body);
}
