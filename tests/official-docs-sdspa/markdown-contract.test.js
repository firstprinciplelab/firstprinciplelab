'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import docsConfig from '../../config/docs.js';
import { DocsCatalog } from '../../app/Services/Docs/DocsCatalog.js';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
const catalog = new DocsCatalog(docsConfig);

test('every documentation source is Markdown with bounded front matter and a heading', async () => {
  for (const page of catalog.list()) {
    const source = await readFile(path.join(root, page.sourcePath), 'utf8');
    assert.match(source, /^---\n/);
    assert.match(source, /\n# /);
    assert.ok(Buffer.byteLength(source) < 256 * 1024);
    assert.doesNotMatch(source, /<script\b/i);
  }
});

test('interactive Markdown embeds only stable allowlisted Live component keys', async () => {
  const source = await readFile(path.join(root, 'resources/views/docs/live/interactive-example.md'), 'utf8');
  const embeds = Array.from(source.matchAll(/::live\s+name=([^\s]+)\s+key=([^\s]+)/g));
  assert.ok(embeds.length >= 5);
  assert.ok(embeds.every((match) => match[1].startsWith('docs-') && match[2].startsWith('docs:')));
});
