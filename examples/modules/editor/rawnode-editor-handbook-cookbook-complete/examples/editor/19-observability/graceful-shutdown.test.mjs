'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorOutboxWorker } from 'rawnode/editor';
import { createEditorTestHarness, MemoryEditorOutboxRepository } from 'rawnode/editor/testing';

test('engine and outbox shutdown are idempotent', async () => {
  const harness = createEditorTestHarness({ seed: 'shutdown' });
  const worker = new EditorOutboxWorker({ outbox: new MemoryEditorOutboxRepository(), events: null, config: { pollIntervalMs: 10 } });
  worker.start();
  await worker.close();
  await worker.close();
  await harness.close();
  await harness.close();
  assert.equal(worker.running, false);
});
