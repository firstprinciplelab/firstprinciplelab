'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WriteQueue } from '../utils/WriteQueue.js';
import { IngressController } from '../flow/IngressController.js';
import { MemoryBudget } from '../flow/MemoryBudget.js';
import { FakeSocket } from '../testing/FakeSocket.js';

test('WriteQueue waits for drain and flushes bounded queued writes', async () => {
  const socket = new FakeSocket({ blocked: true });
  const queue = new WriteQueue(socket, { maxQueueBytes: 1024, maxQueueItems: 4, maxSocketWritableBytes: 4096 });
  const first = queue.writeAsync(Buffer.from([0]), Buffer.from('one'));
  const second = queue.writeAsync(Buffer.from([0]), Buffer.from('two'));
  assert.equal(queue.backpressured, true);
  assert.equal(queue.queuedItems, 1);
  socket.release();
  await Promise.all([first, second]);
  assert.equal(queue.queuedItems, 0);
  assert.equal(queue.snapshot().writtenFrames, 2);
  queue.close();
});

test('WriteQueue rejects before admission when queue capacity is exceeded', async () => {
  const socket = new FakeSocket({ blocked: true });
  const queue = new WriteQueue(socket, { maxQueueBytes: 4, maxQueueItems: 1, destroyOnOverflow: false, overflow: 'reject' });
  void queue.write(Buffer.from([0]), Buffer.from('abc'));
  await assert.rejects(queue.writeAsync(Buffer.from([0]), Buffer.from('overflow')), (error) => error.code === 'TCP_WRITE_QUEUE_OVERFLOW');
  queue.close();
});

test('IngressController pauses at high water and resumes at low water', async () => {
  const socket = new FakeSocket();
  const ingress = new IngressController(socket, { maxBytes: 32, maxFrames: 4, highWaterBytes: 8, lowWaterBytes: 2 });
  let release;
  ingress.enqueue(Buffer.alloc(8), 1, () => new Promise((resolve) => { release = resolve; }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(socket.paused, true);
  release();
  await ingress.waitForIdle();
  assert.equal(socket.paused, false);
  ingress.close();
});

test('MemoryBudget enforces and releases global capacity', () => {
  const budget = new MemoryBudget({ maxBytes: 10 });
  const release = budget.reserve(8);
  assert.throws(() => budget.reserve(3), /memory budget exceeded/i);
  release();
  assert.equal(budget.usedBytes, 0);
});

test('WriteQueue removes aborted queued writes immediately and releases capacity', async () => {
  const socket = new FakeSocket({ blocked: true });
  const queue = new WriteQueue(socket, { maxQueueBytes: 64, maxQueueItems: 2, destroyOnOverflow: false, overflow: 'reject' });
  queue.write(Buffer.from('h'), Buffer.from('first'));
  const controller = new AbortController();
  const pending = queue.writeAsync(Buffer.from('h'), Buffer.from('second'), { signal: controller.signal });
  assert.equal(queue.queuedItems, 1);
  controller.abort(new Error('cancelled'));
  await assert.rejects(pending, /cancelled/);
  assert.equal(queue.queuedItems, 0);
  assert.equal(queue.queuedBytes, 0);
  queue.close();
});

test('WriteQueue close resolves idle waiters while socket is backpressured', async () => {
  const socket = new FakeSocket({ blocked: true });
  const queue = new WriteQueue(socket, { destroyOnOverflow: false });
  const pending = queue.writeAsync(Buffer.from('h'), Buffer.from('body'));
  const idle = queue.waitForIdle();
  queue.close(new Error('closed'));
  await assert.rejects(pending, /closed/);
  await idle;
  await queue.close();
});

test('IngressController supports bounded parallel handlers when explicitly enabled', async () => {
  const ingress = new IngressController(null, { maxBytes: 64, maxFrames: 8, maxConcurrent: 2 });
  let active = 0;
  let peak = 0;
  const releases = [];
  const handler = async () => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => releases.push(resolve));
    active--;
  };
  ingress.enqueue(Buffer.alloc(1), 1, handler);
  ingress.enqueue(Buffer.alloc(1), 1, handler);
  ingress.enqueue(Buffer.alloc(1), 1, handler);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(peak, 2);
  assert.equal(ingress.snapshot().activeHandlers, 2);
  releases.splice(0).forEach((resolve) => resolve());
  await new Promise((resolve) => setImmediate(resolve));
  releases.splice(0).forEach((resolve) => resolve());
  await ingress.waitForIdle();
  assert.equal(ingress.snapshot().completed, 3);
});
