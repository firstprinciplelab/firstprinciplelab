'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'events' });
const received = [];
const names = [
  'editor:document:created',
  'editor:operation:applied',
  'editor:document:updated',
  'editor:document:deleted',
];
for (const name of names) harness.events.on(name, (payload) => received.push({ name, payload }));
try {
  const document = await harness.create({ id: 'event-doc', text: 'Events' });
  await harness.apply(document.id, harness.operation('set_title', { id: 'event-title', baseVersion: 0, title: 'Event title' }));
  await harness.engine.delete(document.id, harness.context());
  process.stdout.write(`${JSON.stringify(received.map(({ name, payload }) => ({ name, documentId: payload?.document?.id || payload?.documentId || null })), null, 2)}\n`);
} finally {
  harness.events.removeAllListeners();
  await harness.close();
}
