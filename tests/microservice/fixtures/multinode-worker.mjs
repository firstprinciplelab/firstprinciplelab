'use strict';

import http from 'node:http';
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

const MODE = process.env.RAWNODE_TEST_MODE || 'normal';
const KEY = process.env.RAWNODE_TEST_KEY || '0123456789abcdef0123456789abcdef';

const definition = defineService('failure-lab', {
  version: '1.0.0',
  operations: {
    find: {
      kind: 'query',
      delivery: 'request-ack',
      transports: ['http'],
      retry: { enabled: true, maxAttempts: 2 },
    },
    mutate: {
      kind: 'command',
      idempotent: false,
      delivery: 'at-most-once',
      idempotency: { required: false },
      transports: ['http'],
      retry: { enabled: true, maxAttempts: 2 },
    },
  },
});
const contracts = new ContractRegistry({ freeze: false });
contracts.register(definition);
const trust = new ServiceTrustStore({ test: { secret: KEY } }, { minimumBytes: 32 });
const signer = new EnvelopeSigner({
  keyId: 'test',
  key: KEY,
  trust,
  minimumKeyBytes: 32,
  requireSignatures: true,
});
const profile = resolveMicroserviceCompatibilityProfile('enterprise');
let executions = 0;
const dispatcher = new ServiceDispatcher({
  contracts,
  signer,
  profile,
  inbox: new MemoryInbox({ ttlMs: 60_000 }),
  idempotency: new MemoryIdempotencyStore({ ttlMs: 60_000 }),
  requireSignatures: true,
  failClosedSecurity: true,
  requireServiceVersion: true,
  requireContractHash: true,
  requireDeadlines: true,
});
dispatcher.register(definition, {
  async find(payload) {
    executions++;
    process.send?.({ type: 'executed', operation: 'find', executions, payload });
    return { found: true, worker: process.pid, payload };
  },
  async mutate(payload) {
    executions++;
    process.send?.({ type: 'executed', operation: 'mutate', executions, payload });
    return { mutated: true, worker: process.pid, payload };
  },
});

const server = http.createServer(async (req, res) => {
  if (MODE === 'crash-on-request') {
    process.send?.({ type: 'crashing' });
    process.exit(17);
    return;
  }

  try {
    const envelope = await readJson(req);
    const value = await dispatcher.dispatch(envelope, {
      transport: 'http',
      request: req,
      response: res,
    });

    if (MODE === 'drop-after-dispatch') {
      process.send?.({ type: 'dropped', operation: envelope.operation, messageId: envelope.id });
      res.socket?.destroy();
      return;
    }

    sendJson(res, 200, {
      ok: true,
      delivery: 'acknowledged',
      value,
      messageId: envelope.id,
      attemptId: envelope.attemptId,
      requestId: envelope.requestId,
      correlationId: envelope.correlationId,
    });
  } catch (error) {
    sendJson(res, Number(error?.status) || 500, {
      ok: false,
      delivery: error?.delivery || 'serverRejected',
      error: {
        code: error?.code || 'ERROR',
        message: error?.message || String(error),
        retryable: error?.retryable === true,
      },
    });
  }
});

server.listen(0, '127.0.0.1', () => {
  process.send?.({
    type: 'ready',
    port: server.address().port,
    pid: process.pid,
    mode: MODE,
    version: definition.version,
    contractHash: definition.contractHash,
  });
});

async function shutdown() {
  dispatcher.beginDrain();
  await new Promise((resolve) => server.close(resolve));
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('message', (message) => {
  if (message?.type === 'snapshot') {
    process.send?.({ type: 'snapshot', executions, health: dispatcher.health() });
  }
  if (message?.type === 'shutdown') void shutdown();
});

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > 2 * 1024 * 1024) {
        reject(Object.assign(new Error('request too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}
function sendJson(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    connection: 'close',
  });
  res.end(body);
}
