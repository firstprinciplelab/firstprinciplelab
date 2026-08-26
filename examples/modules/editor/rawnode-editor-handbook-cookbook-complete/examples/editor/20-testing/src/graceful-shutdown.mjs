'use strict';

import { EditorOutboxWorker } from 'rawnode/editor';
import {
  MemoryEditorOutboxRepository,
  createEditorTestHarness,
} from 'rawnode/editor/testing';

export async function runGracefulShutdown() {
  const harness = createEditorTestHarness({ seed: 'shutdown-example' });
  const worker = new EditorOutboxWorker({
    outbox: new MemoryEditorOutboxRepository(),
    events: null,
    config: { pollIntervalMs: 10 },
  });
  worker.start();
  await worker.close();
  await harness.close();
  return { workerRunning: worker.running };
}

export default runGracefulShutdown;
