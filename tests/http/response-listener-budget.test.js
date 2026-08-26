'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';

import { Response } from '../../src/http/Response.js';
import { StaticFileMiddleware } from '../../src/http/middleware/StaticFileMiddleware.js';
import {
  ensureResponseListenerBudget,
  pipelineToResponse,
  responseListenerBudgetSnapshot,
} from '../../src/http/support/ResponseListenerBudget.js';

const exec = promisify(execFile);

function sink() {
  const chunks = [];
  const writable = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  writable.body = () => Buffer.concat(chunks).toString('utf8');
  return writable;
}

async function captureWarnings(run) {
  const original = process.emitWarning;
  const warnings = [];
  process.emitWarning = function capture(warning, ...args) {
    warnings.push(warning instanceof Error ? warning : { name: args[0], message: String(warning) });
  };
  try {
    await run();
  } finally {
    process.emitWarning = original;
  }
  return warnings;
}

test('baseline Node pipeline can cross the generic EventEmitter limit', async () => {
  const script = `
    const { Readable, Writable } = require('node:stream');
    const { pipeline } = require('node:stream/promises');
    const destination = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
    for (let index = 0; index < 6; index++) destination.on('close', () => {});
    pipeline(Readable.from(['baseline']), destination).catch(() => { process.exitCode = 1; });
  `;

  const result = await exec(process.execPath, ['-e', script]);
  assert.match(result.stderr, /MaxListenersExceededWarning/);
});

test('pipelineToResponse preserves backpressure without changing global defaults', async () => {
  const globalBefore = EventEmitter.defaultMaxListeners;
  const destination = sink();
  for (let index = 0; index < 6; index++) destination.on('close', () => {});

  const warnings = await captureWarnings(async () => {
    await pipelineToResponse(Readable.from(['raw', 'node']), destination, {
      maxListeners: 32,
      pipelineHeadroom: 8,
    });
  });

  assert.equal(destination.body(), 'rawnode');
  assert.equal(warnings.some((warning) => warning?.name === 'MaxListenersExceededWarning'), false);
  assert.equal(EventEmitter.defaultMaxListeners, globalBefore);
  assert.equal(destination.getMaxListeners(), 32);

  const snapshot = responseListenerBudgetSnapshot(destination);
  assert.equal(snapshot.budget.maxListeners, 32);
  assert.equal(snapshot.budget.pipelineHeadroom, 8);
});

test('Response.capture applies the application budget before lifecycle listeners', () => {
  const destination = sink();
  destination.statusCode = 200;
  destination.headersSent = false;

  const app = {
    resolve(key) {
      if (key === 'http.responseListenerBudget') {
        return { maxListeners: 48, pipelineHeadroom: 12 };
      }
      throw new Error(`Unknown binding: ${key}`);
    },
  };

  const response = Response.capture(destination, app, null);
  assert.equal(destination.getMaxListeners(), 48);
  assert.equal(destination.listenerCount('finish'), 1);
  assert.equal(destination.listenerCount('close'), 1);

  destination.emit('finish');
  assert.equal(response.raw, null);
  assert.equal(destination.listenerCount('finish'), 0);
  assert.equal(destination.listenerCount('close'), 0);
});

test('listener capacity remains bounded and response-local', () => {
  const first = sink();
  const second = sink();
  const globalBefore = EventEmitter.defaultMaxListeners;

  first.setMaxListeners(256);
  for (let index = 0; index < 250; index++) first.on('close', () => {});
  ensureResponseListenerBudget(first, { maxListeners: 32, pipelineHeadroom: 8 });
  ensureResponseListenerBudget(second, { maxListeners: 64, pipelineHeadroom: 16 });

  assert.equal(first.getMaxListeners(), 256);
  assert.equal(second.getMaxListeners(), 64);
  assert.equal(EventEmitter.defaultMaxListeners, globalBefore);
});

test('current StaticFileMiddleware streams through the protected response path', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-http-listener-budget-'));
  const expected = 'current-http-static-pipeline';
  await writeFile(path.join(root, 'asset.txt'), expected);

  const app = {
    resolve(key) {
      if (key === 'http.responseListenerBudget') {
        return { maxListeners: 32, pipelineHeadroom: 8 };
      }
      throw new Error(`Unknown binding: ${key}`);
    },
  };

  const middleware = new StaticFileMiddleware(root, {
    mount: '/',
    skipNoExt: false,
    memoryCacheEnabled: false,
  });

  const server = http.createServer(async (req, rawRes) => {
    for (let index = 0; index < 6; index++) rawRes.on('close', () => {});

    const request = {
      raw: req,
      method: req.method,
      headers: req.headers,
      path: () => new URL(req.url, 'http://rawnode.local').pathname,
    };
    const response = {
      raw: rawRes,
      app,
      status(code) { rawRes.statusCode = code; return this; },
      setHeader(name, value) { rawRes.setHeader(name, value); return this; },
      end(body) { rawRes.end(body); return this; },
    };

    try {
      await middleware.handle(request, response, () => {
        rawRes.statusCode = 404;
        rawRes.end('not-found');
      });
    } catch (error) {
      rawRes.statusCode = 500;
      rawRes.end(error.message);
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();

  try {
    const warnings = await captureWarnings(async () => {
      const body = await new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${address.port}/asset.txt`, (response) => {
          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.once('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
          response.once('error', reject);
        }).once('error', reject);
      });
      assert.equal(body, expected);
    });

    assert.equal(warnings.some((warning) => warning?.name === 'MaxListenersExceededWarning'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});