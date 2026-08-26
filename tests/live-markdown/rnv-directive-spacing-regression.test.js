'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { compileWithMeta } from '../../src/view/compiler/index.js';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function render(source, data = {}) {
  const compiled = compileWithMeta(source, {
    compiler: 'ir',
    target: 'ssr',
    hydrate: false,
  });
  assert.doesNotMatch(compiled.code, /(?:if|for)\s*\(\s*\)/);
  const fn = new AsyncFunction('data', 'escape', 'ctx', compiled.code);
  return await fn(data, escapeHtml, {});
}

test('IR directives accept Blade-style whitespace before argument lists', async () => {
  const source = `@if (sent)<p>{{ message }}</p>@else<p>waiting</p>@endif`;
  assert.equal(await render(source, { sent: true, message: 'ready' }), '<p>ready</p>');
  assert.equal(await render(source, { sent: false, message: 'ready' }), '<p>waiting</p>');
});

test('foreach ternaries scope both branches and preserve loop locals', async () => {
  const source = `@foreach ((Array.isArray(results) ? results : []) as result)<i>{{ result.title }}</i>@endforeach`;
  assert.equal(await render(source, { results: [{ title: 'One' }, { title: 'Two' }] }), '<i>One</i><i>Two</i>');
});

test('boolean attributes keep separators around dynamic attributes and tag closers', async () => {
  const html = await render('<section data-probe data-key="{{ key }}"><input data-input /></section>', { key: 'x' });
  assert.match(html, /data-probe data-key="x"/);
  assert.match(html, /data-input\s+\/>/);
});

test('object literal keys remain unscoped while ternary values are scoped', async () => {
  const source = `{{ JSON.stringify({ label: enabled ? title : fallback }) }}`;
  const html = await render(source, { enabled: false, title: 'Primary', fallback: 'Fallback' });
  assert.equal(html, '{&quot;label&quot;:&quot;Fallback&quot;}');
});

test('the exact Counter, Contact, Search, and nested controls compile and render', async () => {
  const root = process.cwd();
  const cases = [
    ['resources/views/components/docs/live-counter-controls.rnv', { count: 4, step: 2, errors: {} }, ['>4<', 'rn-click="increment"']],
    ['resources/views/components/docs/markdown-contact-panel.rnv', { sent: false, contact: { data: { name: "O\'Brien", email: 'o@example.test', message: 'Hello from RawNode' }, errors: {} } }, ['O&#39;Brien', 'rn-submit="submit"']],
    ['resources/views/components/docs/docs-search-panel.rnv', { query: 'live', results: [{ href: '/docs/live', title: 'Live', summary: "What\'s new" }] }, ['data-rn-docs-search data-rn-key=', 'What&#39;s new']],
    ['resources/views/components/docs/markdown-parent-controls.rnv', {}, ['rn-click="rerenderParent"']],
  ];

  for (const [relative, data, fragments] of cases) {
    const source = await readFile(path.join(root, relative), 'utf8');
    const html = await render(source, data);
    for (const fragment of fragments) assert.ok(html.includes(fragment), `${relative} missing ${fragment}`);
  }
});

test('Markdown examples inherit render context instead of serializing objects into directive attributes', async () => {
  const root = process.cwd();
  const cases = [
    ['resources/views/live/markdown-counter.md', '::live-counter-controls /'],
    ['resources/views/live/markdown-contact-form.md', '::markdown-contact-panel /'],
    ['resources/views/live/docs-search.md', '::docs-search-panel /'],
  ];
  for (const [relative, expected] of cases) {
    const source = await readFile(path.join(root, relative), 'utf8');
    assert.ok(source.includes(expected));
    assert.doesNotMatch(source, /(?:contact|results)=['"]?\[\[/);
  }
});
