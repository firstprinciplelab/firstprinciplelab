#!/usr/bin/env node
'use strict';

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { VIEW_DOCS_PAGES } from '../../config/docs/menus/view/catalog.js';

const root = path.resolve(process.argv[2] || process.cwd());
const failures = [];
for (const page of VIEW_DOCS_PAGES) {
  const file = path.join(root, page.source);
  try {
    await stat(file);
    const source = await readFile(file, 'utf8');
    if (!source.startsWith('---\n')) failures.push(`${page.source}: front matter missing`);
    if (!source.includes(`pageId: ${page.id}`)) failures.push(`${page.source}: pageId mismatch`);
    if (!source.includes('contentStatus: published')) failures.push(`${page.source}: not published`);
    if (!source.includes(`# ${page.title}`)) failures.push(`${page.source}: title mismatch`);
    if (/\bTODO\b|placeholder|lorem ipsum/i.test(source)) failures.push(`${page.source}: unfinished content marker`);
    const words = source.replace(/^---[\s\S]*?---/m, '').trim().split(/\s+/).filter(Boolean).length;
    if (words < 500) failures.push(`${page.source}: only ${words} words`);
    const fences = (source.match(/^```/gm) || []).length;
    if (fences % 2 !== 0) failures.push(`${page.source}: unbalanced code fence`);
  } catch (error) {
    failures.push(`${page.source}: ${error.message}`);
  }
}
if (failures.length) {
  for (const failure of failures) console.error(failure);
  process.exitCode = 1;
} else {
  console.log(`Verified ${VIEW_DOCS_PAGES.length} RawNode View documentation pages.`);
}
