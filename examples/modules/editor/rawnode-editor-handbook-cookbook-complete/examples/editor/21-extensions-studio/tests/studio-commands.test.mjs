'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocumentationStudioToolkit } from '../src/studio-commands.mjs';

test('Studio commands, panels, and plugins remain outside the editor-owned canvas', async () => {
  const calls = [];
  const editor = {
    async flush() { calls.push(['flush']); return { ok: true }; },
    insertBlock(type, options) { calls.push(['insertBlock', type, options]); return true; },
  };
  const toolkit = createDocumentationStudioToolkit({ editor });

  assert.deepEqual(
    toolkit.commands.list().map((command) => command.id),
    ['docs.save', 'docs.insertAdmonition'],
  );
  await toolkit.commands.execute('docs.save');
  await toolkit.commands.execute('docs.insertAdmonition', {}, 'warning');
  assert.deepEqual(calls.map(([name]) => name), ['flush', 'insertBlock']);
  assert.equal(toolkit.panels.list('right')[0].id, 'docs.inspector');

  let mounted = 0;
  let cleaned = 0;
  await toolkit.plugins.install({
    name: 'docs.review-tools',
    requires: ['editor.commands'],
    mount() { mounted += 1; return () => { cleaned += 1; }; },
  });
  assert.equal(mounted, 1);
  await toolkit.plugins.destroy();
  assert.equal(cleaned, 1);
});
