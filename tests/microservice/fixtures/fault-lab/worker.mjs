#!/usr/bin/env node
'use strict';

import http from 'node:http';
import { createHash } from 'node:crypto';
import {
  access,
  appendFile,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const directory = path.dirname(fileURLToPath(import.meta.url));
const runtimeRoot = await locateRuntimeRoot(directory);
const runtime = await import(pathToFileURL(path.join(runtimeRoot, 'src/microservice/index.js')).href);
const {
  ContractRegistry,
  DeliveryState,
  EnvelopeSigner,
  SemanticProfileEnforcer,
  ServiceDispatcher,
  ServiceTrustStore,
  defineService,
  resolveMicroserviceCompatibilityProfile,
} = runtime;


async function locateRuntimeRoot(start) {
  let current = path.resolve(start);
  for (let depth = 0; depth < 12; depth++) {
    for (const candidate of [current, path.join(current, 'overlay')]) {
      try {
        await access(path.join(candidate, 'src/microservice/index.js'));
        return candidate;
      } catch {}
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`Unable to locate RawNode Microservice runtime from ${start}.`);
}

const workerId = process.env.WORKER_ID || `worker-${process.pid}`;
const root = path.resolve(process.env.FAULT_LAB_ROOT || process.cwd());
const inboxRoot = path.join(root, 'inbox');
const executionLog = path.join(root, 'executions.jsonl');
const dropResponseOnce = process.env.DROP_RESPONSE_ONCE === '1';
const key = Buffer.from(process.env.MICROSERVICE_KEY_BASE64 || '', 'base64');
if (key.byteLength < 32) throw new Error('FAULT LAB requires a 32-byte signing key.');
await mkdir(inboxRoot, { recursive: true });

class SharedFileInbox {
  constructor(directory) {
    this.directory = directory;
    this.pollMs = 10;
  }

  file(id) {
    const digest = createHash('sha256').update(String(id)).digest('hex');
    return path.join(this.directory, `${digest}.json`);
  }

  async begin(id, metadata = {}) {
    const file = this.file(id);
    try {
      const handle = await open(file, 'wx');
      try {
        await handle.writeFile(JSON.stringify({
          id: String(id),
          state: 'processing',
          metadata,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }));
      } finally {
        await handle.close();
      }
      return true;
    } catch (error) {
      if (error?.code === 'EEXIST') return false;
      throw error;
    }
  }

  async get(id) {
    try { return JSON.parse(await readFile(this.file(id), 'utf8')); }
    catch (error) { if (error?.code === 'ENOENT') return null; throw error; }
  }

  async wait(id, options = {}) {
    const deadlineAt = Number(options.deadlineAt || Date.now() + 15_000);
    while (Date.now() < deadlineAt) {
      if (options.signal?.aborted) throw options.signal.reason;
      const record = await this.get(id);
      if (!record || record.state !== 'processing') return record;
      await sleep(this.pollMs, undefined, { signal: options.signal });
    }
    throw Object.assign(new Error('Timed out waiting for shared inbox completion.'), {
      code: 'FAULT_LAB_INBOX_TIMEOUT',
      retryable: true,
    });
  }

  async complete(id, result) {
    const current = await this.get(id);
    if (!current) return false;
    await atomicJson(this.file(id), {
      ...current,
      state: 'completed',
      result,
      updatedAt: Date.now(),
      completedAt: Date.now(),
    });
    return true;
  }

  async fail(id, error, options = {}) {
    if (options.retain !== true) {
      await rm(this.file(id), { force: true });
      return true;
    }
    const current = await this.get(id);
    if (!current) return false;
    await atomicJson(this.file(id), {
      ...current,
      state: 'failed',
      error: { code: error?.code || null, message: error?.message || String(error) },
      updatedAt: Date.now(),
    });
    return true;
  }

  snapshot() { return { driver: 'fault-lab-file', directory: this.directory }; }
  async close() {}
}


const profile = resolveMicroserviceCompatibilityProfile('enterprise');
const definition = createDefinition();
const contracts = new ContractRegistry({ freeze: false });
contracts.register(definition);
const trust = new ServiceTrustStore({ fault: { secret: key } }, { minimumBytes: 32 });
const signer = new EnvelopeSigner({
  keyId: 'fault',
  key,
  trust,
  requireSignatures: true,
  minimumKeyBytes: 32,
  replayTtlMs: 60_000,
});
const inbox = new SharedFileInbox(inboxRoot);
let dropped = false;
const dispatcher = new ServiceDispatcher({
  contracts,
  profile,
  enforcer: new SemanticProfileEnforcer(profile),
  signer,
  inbox,
  maxPayloadBytes: 1024 * 1024,
  maxMetadataBytes: 64 * 1024,
  maxResponseBytes: 1024 * 1024,
  failClosedAuthorization: true,
});
dispatcher.register(definition, {
  async reflect(payload, context) {
    await appendFile(executionLog, `${JSON.stringify({
      workerId,
      messageId: context.envelope.id,
      attemptId: context.envelope.attemptId,
      at: Date.now(),
    })}\n`);
    if (payload?.delayMs) await sleep(Number(payload.delayMs), undefined, { signal: context.signal });
    return {
      ok: true,
      value: payload?.value ?? null,
      workerId,
      messageId: context.envelope.id,
      attemptId: context.envelope.attemptId,
    };
  },
});

const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(404).end();
    return;
  }
  try {
    const envelope = await readJson(req, 2 * 1024 * 1024);
    const value = await dispatcher.dispatch(envelope, {
      transport: 'http',
      signal: requestSignal(req),
    });
    if (dropResponseOnce && !dropped) {
      dropped = true;
      req.socket.destroy();
      return;
    }
    respond(res, 200, {
      ok: true,
      delivery: DeliveryState.ACKNOWLEDGED,
      value,
    });
  } catch (error) {
    if (res.destroyed) return;
    respond(res, Number(error?.status) || 500, {
      ok: false,
      delivery: error?.delivery || DeliveryState.SERVER_REJECTED,
      error: {
        code: error?.code || 'FAULT_LAB_ERROR',
        message: error?.message || String(error),
        retryable: error?.retryable === true,
      },
    });
  }
});
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  process.send?.({
    type: 'ready',
    workerId,
    port: typeof address === 'object' && address ? address.port : null,
    contractHash: definition.contractHash,
  });
});

process.on('message', (message) => {
  if (message?.type === 'close') void close(0);
  if (message?.type === 'crash') process.exit(91);
});
process.on('SIGTERM', () => void close(0));
process.on('SIGINT', () => void close(0));

async function close(code) {
  dispatcher.beginDrain();
  await dispatcher.waitForIdle(2_000).catch(() => false);
  await new Promise((resolve) => server.close(resolve));
  await inbox.close();
  process.exit(code);
}

function createDefinition() {
  return defineService('fault.echo', {
    version: '1.0.0',
    operations: {
      reflect: {
        kind: 'query',
        version: '1.0.0',
        delivery: 'request-ack',
        transports: ['http'],
        retry: { enabled: true, maxAttempts: 3 },
      },
    },
  });
}

async function atomicJson(file, value) {
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, JSON.stringify(value));
  await rename(temporary, file);
}

async function readJson(req, maxBytes) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

function requestSignal(req) {
  const controller = new AbortController();
  req.once('aborted', () => controller.abort(Object.assign(new Error('Request aborted.'), { code: 'FAULT_LAB_REQUEST_ABORTED' })));
  return controller.signal;
}

function respond(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  });
  res.end(body);
}
