'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { compileMarkdownView } from '../../src/view/markdown/index.js';
import { SdspaViewAdapter } from '../../src/sdspa/server/SdspaViewAdapter.js';

function actualMarkdownView(root) {
  return {
    async compileMarkdown(name, data = {}, options = {}) {
      return await compileMarkdownView(name, root, data, options);
    },
  };
}

test('the SDSPA Markdown adapter compiles a real RawNode Markdown source', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-markdown-'));
  try {
    await mkdir(path.join(root, 'pages'), { recursive: true });
    await writeFile(
      path.join(root, 'pages', 'account.md'),
      [
        '---',
        'title: Account Settings',
        'description: Manage [[user.name]] account preferences.',
        'tocDepth: 4',
        'assets: [/assets/css/account.css]',
        'modules: [/assets/js/account.js]',
        '---',
        '',
        '# Account Settings',
        '',
        'Welcome, [[user.name]].',
        '',
        '## Security',
        '',
        'Review active sessions.',
      ].join('\n'),
      'utf8',
    );

    const adapter = new SdspaViewAdapter({
      view: actualMarkdownView(root),
    });

    const result = await adapter.renderResult(
      'pages.account',
      { user: { name: 'RawNode' } },
      { format: 'markdown', markdownOptions: { tocDepth: 4 } },
    );

    assert.equal(result.format, 'markdown');
    assert.equal(result.title, 'Account Settings');
    assert.match(result.html, /Account Settings/);
    assert.match(result.html, /Welcome, RawNode\./);
    assert.equal(result.layoutData.toc.length, 2);
    assert.equal(result.layoutData.meta.description, 'Manage RawNode account preferences.');
    assert.deepEqual(result.assets, ['/assets/css/account.css']);
    assert.deepEqual(result.modules, ['/assets/js/account.js']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
