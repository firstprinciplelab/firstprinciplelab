import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('file presentation uses the exact required protocol for every included file', async () => {
  const source = await readFile('docs/FILE-PRESENTATION.md', 'utf8');
  const files = [...source.matchAll(/^\*\*File\*\*: `([^`]+)`$/gm)].map((match) => match[1]);
  const anchors = [...source.matchAll(/^\*\*Anchor\*\*: This file does not currently exist\.$/gm)].length;
  const actions = [...source.matchAll(/^\*\*Action\*\*: Create the file\.$/gm)].length;
  const payloads = [...source.matchAll(/^\*\*Payload\*\*:/gm)].length;
  assert.ok(files.length >= 170);
  assert.equal(anchors, files.length);
  assert.equal(actions, files.length);
  assert.equal(payloads, files.length);
  assert.ok(files.includes('examples/fs/01-local-quick-start/example-02-local-quick-start.mjs'));
  assert.ok(files.includes('applications/public-media-library/app/Services/MediaStorageService.js'));
  assert.ok(files.includes('applications/enterprise-storage-vault/app/Services/VaultStorageService.js'));
});
