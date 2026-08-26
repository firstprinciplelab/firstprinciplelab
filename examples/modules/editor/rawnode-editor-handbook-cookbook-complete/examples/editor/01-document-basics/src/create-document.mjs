'use strict';

import {
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';
import {
  DeterministicEditorIdGenerator,
  FakeClock,
} from 'rawnode/editor/testing';

const ids = new DeterministicEditorIdGenerator({ seed: 'document-basics' });
const clock = new FakeClock('2026-07-31T00:00:00.000Z');
const schema = createDefaultEditorSchema({ compile: true, idGenerator: ids });

const document = createEditorDocument({
  id: 'article-welcome',
  title: 'Welcome to RawNode Editor',
  status: 'draft',
  meta: {
    slug: 'welcome-to-rawnode-editor',
    description: 'A normalized structured document.',
  },
  blocks: [
    { id: 'heading-intro', type: 'heading', attrs: { level: 1 }, children: [{ text: 'RawNode Editor' }] },
    { id: 'paragraph-intro', type: 'paragraph', children: [{ text: 'Primitive Node.js, structured content, and safe rendering.' }] },
    { id: 'quote-philosophy', type: 'quote', children: [{ text: 'The document model is authoritative; HTML is an output.' }] },
    { id: 'code-example', type: 'code', attrs: { language: 'js' }, code: "console.log('RawNode');" },
    { id: 'image-logo', type: 'image', src: 'https://rawnode.dev/assets/logo.png', alt: 'RawNode logo' },
  ],
}, schema, { clock: { now: () => clock.date() }, idGenerator: ids });

process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
