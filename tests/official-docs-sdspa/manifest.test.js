'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import docsConfig from '../../config/docs.js';
import { DocsCatalog } from '../../app/Services/Docs/DocsCatalog.js';
import { DocsManifest } from '../../app/Services/Docs/DocsManifest.js';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('manifest hashes every catalog source and validates its own integrity shape', async () => {
  const catalog = new DocsCatalog(docsConfig);
  const service = new DocsManifest({ root, config: { ...docsConfig, manifestIntegrity: '' }, catalog });
  const manifest = await service.build();
  assert.equal(manifest.pages.length, catalog.list().length);
  assert.match(manifest.integrity, /^[a-f0-9]{64}$/);
  assert.equal(service.validate(manifest), true);
  assert.ok(manifest.pages.every((entry) => /^[a-f0-9]{64}$/.test(entry.contentHash)));
});

test('manifest metadata reconciles into the immutable catalog without mutation errors', async () => {
  const catalog = new DocsCatalog(docsConfig);
  const service = new DocsManifest({ root, config: { ...docsConfig, manifestIntegrity: '', manifestMode: 'development' }, catalog });
  const manifest = await service.load({ refresh: true });
  const page = catalog.resolvePath('/docs/1.x');
  assert.equal(page.contentHash, manifest.pages.find((entry) => entry.id === page.id)?.contentHash);
  assert.ok(Object.isFrozen(page));
  assert.ok(page.sourceBytes > 0);
});

test('documentation artifacts use a deterministic build timestamp', async () => {
  const catalog = new DocsCatalog(docsConfig);
  const service = new DocsManifest({ root, config: { ...docsConfig, manifestIntegrity: '' }, catalog });
  const first = await service.build();
  const second = await service.build();
  assert.equal(first.generatedAt, docsConfig.buildTimestamp);
  assert.equal(second.generatedAt, docsConfig.buildTimestamp);
  assert.equal(first.integrity, second.integrity);
  assert.ok(first.pages.every((entry) => entry.lastModified === docsConfig.buildTimestamp));
});
