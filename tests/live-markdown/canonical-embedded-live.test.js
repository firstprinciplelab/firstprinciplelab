'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class MarkdownParent extends LiveComponent {
  static key = 'canonical-markdown-parent';
  static view = {
    name: 'live.parent',
    format: 'markdown',
    trust: 'application',
    options: { components: true },
  };

  constructor(context = {}) {
    super(context);
    this.renderedChildren = [];
  }

  async child(name, props = {}, options = {}) {
    this.renderedChildren.push({ name, props, options });
    return `<section raw-live data-rn-key="${options.key}">${name}:${props.count}</section>`;
  }
}

test('canonical RawNode View ::live directive delegates to the existing Live child tree contract', async (t) => {
  const viewEntry = path.resolve(process.cwd(), 'src/view/index.js');
  const bridgeSource = path.resolve(process.cwd(), 'resources/views/components/docs/live.rnv');
  try {
    await access(viewEntry);
    await access(bridgeSource);
  } catch {
    t.skip('Canonical RawNode View and the Live Markdown bridge are not present in this standalone directory.');
    return;
  }

  const module = await import(pathToFileURL(viewEntry).href);
  const RawView = module.RawView || module.default;
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-live-markdown-bridge-'));

  try {
    await mkdir(path.join(root, 'components', 'docs'), { recursive: true });
    await mkdir(path.join(root, 'live'), { recursive: true });
    await copyFile(bridgeSource, path.join(root, 'components', 'docs', 'live.rnv'));
    await writeFile(path.join(root, 'live', 'parent.md'), [
      '# Embedded Live proof',
      '',
      '::live name=metric-card key=metric:requests props=\'{"count":7}\' /',
    ].join('\n'));

    const view = new RawView({ root, watch: false, markdown: {} });
    const renderer = new LiveViewRenderer({
      view,
      production: true,
      config: {
        markdown: {
          liveComponents: {
            allow: ['metric-*'],
            requireStableKey: true,
          },
        },
      },
    });
    const component = new MarkdownParent({ view, viewRenderer: renderer });
    component.state = {};

    const result = await renderer.render(component);
    assert.match(result.html, /raw-live/);
    assert.match(result.html, /metric-card:7/);
    assert.deepEqual(component.renderedChildren, [{
      name: 'metric-card',
      props: { count: 7 },
      options: { key: 'metric:requests', refresh: false },
    }]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
