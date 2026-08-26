'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';


test('canonical RawNode View compiler renders escaped Markdown, front matter, stable TOC, and code fences', async (t) => {
  const viewEntry = path.resolve(process.cwd(), 'src/view/index.js');
  try { await access(viewEntry); }
  catch { t.skip('Canonical RawNode View source is not present in this standalone overlay directory.'); return; }

  const module = await import(pathToFileURL(viewEntry).href);
  const RawView = module.RawView || module.default;
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-live-markdown-view-'));
  try {
    await mkdir(path.join(root, 'live'), { recursive: true });
    await writeFile(path.join(root, 'live', 'proof.md'), [
      '---',
      'title: Counter [[count]]',
      '---',
      '# Counter [[count]]',
      '',
      '[unsafe](javascript:alert(1))',
      '',
      '```js',
      '<script>never()</script>',
      '```',
    ].join('\n'));
    const view = new RawView({ root, watch: false, markdown: {} });
    const compiled = await view.compileMarkdown('live.proof', { count: 4 }, { toc: true });
    assert.equal(compiled.title, 'Counter 4');
    assert.equal(compiled.toc[0].id, 'counter-4');
    assert.match(compiled.html, /id="counter-4"/);
    assert.doesNotMatch(compiled.html, /href="javascript:/);
    assert.match(compiled.html, /&lt;script&gt;never\(\)&lt;\/script&gt;/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
