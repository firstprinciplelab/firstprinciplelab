'use strict';

import {
  createDefaultEditorSchema,
  normalizeEditorDocument,
} from 'rawnode/editor';
import { DeterministicEditorIdGenerator, FakeClock } from 'rawnode/editor/testing';

const ids = new DeterministicEditorIdGenerator({ seed: 'normalize' });
const clock = new FakeClock('2026-07-31T01:00:00.000Z');
const schema = createDefaultEditorSchema({
  compile: true,
  idGenerator: ids,
  unknownBlockPolicy: 'preserve',
});

const legacy = {
  _id: 'legacy-document',
  title: 'Legacy input',
  version: '2',
  tenant_id: 'tenant-a',
  workspace_id: 'docs',
  meta: {
    slug: 'legacy-input',
    __proto__: { polluted: true },
  },
  blocks: [
    { type: 'paragraph', children: [{ text: 42 }] },
    { type: 'acme.future-widget', version: 7, payload: { answer: 42 } },
  ],
};

const normalized = normalizeEditorDocument(legacy, schema, {
  clock,
  idGenerator: ids,
});

process.stdout.write(`${JSON.stringify(normalized, null, 2)}\n`);
