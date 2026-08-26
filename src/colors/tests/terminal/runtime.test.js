'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  createColors, MemoryTTY, SignalManager, TerminalWriter, RenderScheduler, InputManager, CursorManager,
} from '../../index.js';

test('coalesced terminal frames settle every caller and honor backpressure', async () => {
  const stream = new MemoryTTY({ backpressureEvery: 1, colorDepth: 24 });
  const colors = createColors({ legacy: false, stream, terminal: { manageSignals: false } });
  try {
    const session = colors.terminal({ stream, handleSignals: false, fps: 1000 });
    const writes = [];
    for (let index = 0; index < 25; index++) writes.push(session.render('status', `frame-${index}`));
    const results = await Promise.all(writes);
    await session.flush();
    assert.equal(results.length, 25);
    assert.match(stream.toString(), /frame-24/);
    assert.equal(session.writer.pendingBytes, 0);
    assert.equal(session.writer.pendingItems, 0);
  } finally {
    await colors.dispose();
  }
});

test('terminal component factories share one managed session', async () => {
  const stream = new MemoryTTY();
  const colors = createColors({ legacy: false, stream, terminal: { manageSignals: false } });
  try {
    const session = colors.terminal({ handleSignals: false, fps: 1000 });
    assert.equal(colors.terminal(), session);
    const bar = session.progress({ total: 2, width: 4 });
    assert.equal(typeof bar.complete, 'function');
    await bar.update(1);
    await bar.complete();
    assert.equal(bar.snapshot().percent, 100);

    const spinner = session.spinner({ text: 'test', intervalMs: 16 });
    spinner.start();
    await spinner.stop('done');
    await spinner.dispose();
  } finally {
    await colors.dispose();
  }
});

test('central signal manager installs one process handler per signal', async () => {
  const before = SignalManager.snapshot();
  const stream = new MemoryTTY();
  const one = createColors({ legacy: false, stream, terminal: { manageSignals: true } });
  const two = createColors({ legacy: false, stream, terminal: { manageSignals: true } });
  try {
    one.terminal({ fresh: true });
    two.terminal({ fresh: true });
    const during = SignalManager.snapshot();
    assert.equal(during.SIGINT, before.SIGINT + 2);
    assert.equal(process.listenerCount('SIGINT') <= 1 + before.SIGINT, true);
  } finally {
    await one.dispose();
    await two.dispose();
  }
  assert.deepEqual(SignalManager.snapshot(), before);
});


test('terminal sessions do not intercept process signals unless explicitly enabled', async () => {
  const before = {
    snapshot: SignalManager.snapshot(),
    sigint: process.listenerCount('SIGINT'),
    sigterm: process.listenerCount('SIGTERM'),
    sighup: process.listenerCount('SIGHUP'),
  };
  const stream = new MemoryTTY();
  const colors = createColors({ legacy: false, stream });
  try {
    colors.terminal({ fresh: true });
    assert.deepEqual(SignalManager.snapshot(), before.snapshot);
    assert.equal(process.listenerCount('SIGINT'), before.sigint);
    assert.equal(process.listenerCount('SIGTERM'), before.sigterm);
    assert.equal(process.listenerCount('SIGHUP'), before.sighup);
  } finally {
    await colors.dispose();
  }
});


test('signal manager dispatches the correct signal and unregisters only its own callback', () => {
  const signal = 'rawnode-colors:test-signal';
  const before = process.listenerCount(signal);
  const one = new SignalManager({ signals: [signal] });
  const two = new SignalManager({ signals: [signal] });
  const received = [];
  const offOne = one.register((name) => received.push(`one:${name}`));
  const offTwo = two.register((name) => received.push(`two:${name}`));

  assert.equal(process.listenerCount(signal), before + 1);
  process.emit(signal);
  assert.deepEqual(received, [`one:${signal}`, `two:${signal}`]);

  offOne();
  received.length = 0;
  process.emit(signal);
  assert.deepEqual(received, [`two:${signal}`]);
  assert.equal(process.listenerCount(signal), before + 1);

  offTwo();
  one.dispose();
  two.dispose();
  assert.equal(process.listenerCount(signal), before);
});


test('input leases are reference-counted and their disposers are idempotent', () => {
  class FakeInput extends EventEmitter {
    constructor() {
      super();
      this.isTTY = true;
      this.raw = false;
      this.rawTransitions = [];
    }
    resume() { return this; }
    setRawMode(value) {
      this.raw = Boolean(value);
      this.rawTransitions.push(this.raw);
      return this;
    }
  }

  const stream = new FakeInput();
  const manager = new InputManager(stream);
  let calls = 0;
  const handler = () => { calls++; };
  const offOne = manager.acquire(handler);
  const offTwo = manager.acquire(handler);

  assert.equal(stream.listenerCount('data'), 1);
  assert.equal(manager.snapshot().rawRefs, 2);
  stream.emit('data', Buffer.from('a'));
  assert.equal(calls, 2);

  assert.equal(offOne(), true);
  assert.equal(offOne(), false);
  assert.equal(stream.raw, true);
  stream.emit('data', Buffer.from('b'));
  assert.equal(calls, 3);

  assert.equal(offTwo(), true);
  assert.equal(stream.raw, false);
  assert.equal(stream.listenerCount('data'), 0);
  assert.deepEqual(stream.rawTransitions, [true, false]);
  manager.close();
});

test('terminal drain timeout rejects the bounded queue and removes temporary listeners', async () => {
  class BlockedStream extends EventEmitter {
    write() { return false; }
  }

  const stream = new BlockedStream();
  const writer = new TerminalWriter(stream, { drainTimeoutMs: 5, maxPendingItems: 4 });
  await assert.rejects(
    () => writer.write('blocked'),
    (error) => error.code === 'COLORS_TERMINAL_DRAIN_TIMEOUT',
  );
  assert.equal(stream.listenerCount('drain'), 0);
  assert.equal(stream.listenerCount('error'), 0);
  assert.equal(stream.listenerCount('close'), 0);
  assert.equal(writer.pendingItems, 0);
  await writer.close({ flush: false });
});

test('scheduler shutdown waits for the active task and rejects tasks that have not started', async () => {
  const scheduler = new RenderScheduler({ fps: 1000, unref: false });
  let release;
  let started;
  const gate = new Promise((resolve) => { release = resolve; });
  const active = new Promise((resolve) => { started = resolve; });

  const first = scheduler.schedule('first', async () => {
    started();
    await gate;
    return 'first';
  });
  const second = scheduler.schedule('second', async () => 'second');

  await active;
  const shutdown = scheduler.shutdown();
  release();
  assert.equal(await first, 'first');
  await assert.rejects(
    () => second,
    (error) => error.code === 'COLORS_RENDER_SCHEDULER_CLOSED',
  );
  await shutdown;
  assert.equal(scheduler.snapshot().closed, true);
});

test('cursor visibility ownership is reference-counted per owner', async () => {
  const stream = new MemoryTTY({ isTTY: true });
  const writer = new TerminalWriter(stream);
  const cursor = new CursorManager(writer);
  const owner = {};

  await cursor.hide(owner);
  await cursor.hide(owner);
  assert.equal(cursor.snapshot().hiddenRefs, 2);
  assert.equal((stream.toString().match(/\x1b\[\?25l/g) || []).length, 1);

  await cursor.show(owner);
  assert.equal(cursor.snapshot().hidden, true);
  assert.equal(stream.toString().includes('\x1b[?25h'), false);

  await cursor.show(owner);
  assert.equal(cursor.snapshot().hidden, false);
  assert.equal((stream.toString().match(/\x1b\[\?25h/g) || []).length, 1);

  const release = await cursor.acquireHidden('lease');
  assert.equal(cursor.snapshot().hidden, true);
  assert.equal(await release(), true);
  assert.equal(await release(), false);
  await writer.close();
});
