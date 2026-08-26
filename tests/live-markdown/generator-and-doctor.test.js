'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MakeLiveMarkdownCommand } from '../../src/live/src/console/MakeLiveMarkdownCommand.js';
import { LiveViewDoctorCommand } from '../../src/live/src/console/LiveViewDoctorCommand.js';

test('make:live-markdown is dry-run by default and creates an explicit .md descriptor only with --apply', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-live-markdown-generator-'));
  const app = { rootPath: root };
  const command = new MakeLiveMarkdownCommand(app);

  try {
    const dry = await command.handle('DocsCounter', '--format=docs', '--trust=application');
    assert.equal(dry.dryRun, true);
    assert.equal(dry.view.extension, '.md');
    assert.equal(dry.view.format, 'docs');
    await assert.rejects(() => access(path.join(root, 'app', 'Live', 'DocsCounter.js')));

    const applied = await command.handle('DocsCounter', '--format=docs', '--trust=application', '--apply');
    assert.equal(applied.dryRun, false);
    const component = await readFile(path.join(root, 'app', 'Live', 'DocsCounter.js'), 'utf8');
    const markdown = await readFile(path.join(root, 'resources', 'views', 'live', 'docs-counter.md'), 'utf8');
    assert.match(component, /format: "docs"/);
    assert.match(component, /static view = \{/);
    assert.match(markdown, /^---/);
    assert.doesNotMatch(markdown, /\.mk\b/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('live:views:doctor reports canonical ownership and no .mk support', async () => {
  const renderer = {
    health: () => ({ ok: true }),
    manifest: () => ({ liveViews: 'rawnode-live-views' }),
  };
  const registry = { list: () => [{ format: 'rnv' }, { format: 'markdown' }, { format: 'docs' }] };
  const view = {
    render() {},
    compileMarkdown() {},
    renderMarkdown() {},
    renderDocs() {},
    renderComponent() {},
  };
  const values = new Map([
    ['live', {}],
    ['view', view],
    ['live.views', renderer],
    ['live.viewFormats', registry],
  ]);
  const app = { resolve: (key) => values.get(key) ?? null };
  const result = await new LiveViewDoctorCommand(app).handle();

  assert.equal(result.ok, true);
  assert.equal(result.policies.markdownAuthority, 'RawNode View');
  assert.equal(result.policies.canonicalMarkdownExtension, '.md');
  assert.equal(result.policies.mkSupported, false);
  assert.deepEqual(result.formats.map((entry) => entry.format), ['rnv', 'markdown', 'docs']);
});
