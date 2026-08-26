'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class SensitiveMarkdown extends LiveComponent {
  static view = { name: 'live.sensitive', format: 'markdown', trust: 'application' };
}

test('Markdown render data excludes protected props, sensitive props, component internals, and executable objects', async () => {
  let captured = null;
  const view = {
    async compileMarkdown(_name, data) {
      captured = data;
      return { html: `<p>${data.visible}</p>`, markdown: '', toc: [], meta: {} };
    },
  };
  const renderer = new LiveViewRenderer({ view });
  const component = new SensitiveMarkdown({ view, viewRenderer: renderer });
  component.publicProps = { visible: 'safe' };
  component.protectedProps = { passwordHash: 'never' };
  component.sensitiveProps = ['passwordHash'];
  component.state = { count: 1 };

  await renderer.render(component);
  assert.equal(captured.visible, 'safe');
  assert.equal(captured.count, 1);
  assert.equal(captured.passwordHash, undefined);
  assert.equal(captured.$component, undefined);
  assert.equal(captured.app, undefined);
  assert.equal(captured.live, undefined);
  assert.equal(typeof captured.liveMarkdownChild, 'function');
});

test('production embedded Live rendering fails closed when no component allowlist is configured', async () => {
  const view = {
    async compileMarkdown(_name, data) {
      return { html: await data.liveMarkdownChild('metric-card', {}, { key: 'metric:one' }), markdown: '' };
    },
  };
  const renderer = new LiveViewRenderer({
    view,
    production: true,
    config: { markdown: { liveComponents: { allow: [] } } },
  });
  const component = new SensitiveMarkdown({ view, viewRenderer: renderer });
  component.state = {};
  component.child = async () => '<div>must-not-render</div>';

  await assert.rejects(
    () => renderer.render(component),
    (error) => error?.code === 'LIVE_MARKDOWN_LIVE_COMPONENT_DENIED',
  );
});

test('production renderer redacts canonical View filesystem failures', async () => {
  const view = {
    async compileMarkdown() {
      throw Object.assign(new Error('ENOENT /private/tenant/secrets/content.md'), { code: 'ENOENT' });
    },
  };
  const renderer = new LiveViewRenderer({ view, production: true });
  const component = new SensitiveMarkdown({ view, viewRenderer: renderer });
  component.state = {};

  await assert.rejects(
    () => renderer.render(component),
    (error) => error?.code === 'LIVE_VIEW_RENDER_FAILED'
      && error.message === 'The Live view could not be rendered.'
      && !error.message.includes('/private/'),
  );
});

test('canonical RawNode View rejects relative and absolute Markdown root escape and escapes executable HTML', async (t) => {
  const viewEntry = path.resolve(process.cwd(), 'src/view/index.js');
  try { await access(viewEntry); }
  catch { t.skip('Canonical RawNode View source is not present in this standalone directory.'); return; }

  const module = await import(pathToFileURL(viewEntry).href);
  const RawView = module.RawView || module.default;
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-live-markdown-security-'));
  const outside = await mkdtemp(path.join(tmpdir(), 'rawnode-live-markdown-outside-'));

  try {
    await mkdir(path.join(root, 'live'), { recursive: true });
    await writeFile(path.join(root, 'live', 'safe.md'), [
      '<script>never()</script>',
      '',
      '[danger](javascript:alert(1))',
    ].join('\n'));
    await writeFile(path.join(outside, 'escape.md'), '# outside');

    const view = new RawView({ root, watch: false, markdown: {} });
    const compiled = await view.compileMarkdown('live.safe');
    assert.match(compiled.html, /&lt;script&gt;never\(\)&lt;\/script&gt;/);
    assert.doesNotMatch(compiled.html, /href="javascript:/);

    await assert.rejects(
      () => view.compileMarkdown('../escape'),
      (error) => error?.code === 'VIEW_MARKDOWN_PATH_OUTSIDE_ROOT',
    );
    await assert.rejects(
      () => view.compileMarkdown(path.join(outside, 'escape.md')),
      (error) => error?.code === 'VIEW_MARKDOWN_PATH_OUTSIDE_ROOT',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
