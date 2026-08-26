#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  VIEW_DOCS_PAGES,
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
} from '../../config/docs/menus/view/catalog.js';
import {
  createViewSearchRecords,
  createViewSitemapEntries,
  createViewCoverageReport,
  createViewDocumentationManifest,
} from '../../config/docs/menus/view/projections.js';

const root = path.resolve(process.argv[2] || process.cwd());
const out = path.join(root, 'storage/framework/docs/view');
const content = [];
for (const page of VIEW_DOCS_PAGES) {
  const file = path.join(root, page.source);
  const source = await readFile(file, 'utf8');
  content.push({
    id: page.id,
    source: page.source,
    bytes: Buffer.byteLength(source),
    sha256: createHash('sha256').update(source).digest('hex'),
    words: source.replace(/^---[\s\S]*?---/m, '').trim().split(/\s+/).filter(Boolean).length,
  });
}
const payload = {
  schemaVersion: 1,
  product: 'rawnode-view-official-documentation',
  version: '1.x',
  buildId: process.env.DOCS_VIEW_BUILD_ID || 'view-docs-1.0.0',
  generatedAt: new Date().toISOString(),
  counts: { pages: VIEW_DOCS_PAGES.length, books: VIEW_DOCS_BOOKS.length, groups: VIEW_DOCS_GROUPS.length },
  coverage: createViewCoverageReport(),
  files: content,
  documentation: createViewDocumentationManifest({ version: '1.x' }),
};
payload.sha256 = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'manifest.json'), JSON.stringify(payload, null, 2) + '\n');
await writeFile(path.join(out, 'search-index.json'), JSON.stringify({ schemaVersion: 1, records: createViewSearchRecords({ version: '1.x' }) }, null, 2) + '\n');
await writeFile(path.join(out, 'sitemap.json'), JSON.stringify({ schemaVersion: 1, entries: createViewSitemapEntries({ version: '1.x' }) }, null, 2) + '\n');
console.log(`Built RawNode View documentation: ${VIEW_DOCS_PAGES.length} pages`);
console.log(`Manifest: ${path.join(out, 'manifest.json')}`);
