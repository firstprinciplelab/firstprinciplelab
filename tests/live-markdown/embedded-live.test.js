'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class Parent extends LiveComponent {
  static view = { name: 'live.parent', format: 'markdown', options: { components: true } };
  constructor(context) {
    super(context);
    this.children = [];
  }
  async child(name, props, options) {
    this.children.push({ name, props, options });
    return `<section raw-live data-rn-key="${options.key}">${name}:${props.count}</section>`;
  }
}


test('trusted ::live component blocks use the existing parent.child tree contract', async () => {
  let bridge = null;
  const view = {
    async compileMarkdown(_name, data) {
      bridge = data.liveMarkdownChild;
      const html = await data.liveMarkdownChild('metric-card', { count: 7 }, { key: 'requests' });
      return { html, markdown: '::live', toc: [], meta: {}, title: null };
    },
  };
  const renderer = new LiveViewRenderer({
    view,
    production: true,
    config: { markdown: { liveComponents: { allow: ['metric-*'] } } },
  });
  const parent = new Parent({ view, viewRenderer: renderer, depth: 0 });
  parent.state = {};

  const result = await renderer.render(parent);
  assert.equal(typeof bridge, 'function');
  assert.match(result.html, /metric-card:7/);
  assert.deepEqual(parent.children, [{ name: 'metric-card', props: { count: 7 }, options: { key: 'requests', refresh: false } }]);
});


test('embedded Live components require allowlisted names and stable keys', async () => {
  const view = {
    async compileMarkdown(_name, data) {
      return { html: await data.liveMarkdownChild('denied', {}, { key: 'denied-key' }), markdown: '' };
    },
  };
  const renderer = new LiveViewRenderer({
    view,
    production: true,
    config: { markdown: { liveComponents: { allow: ['allowed-*'] } } },
  });
  const parent = new Parent({ view, viewRenderer: renderer });
  parent.state = {};
  await assert.rejects(() => renderer.render(parent), (error) => error?.code === 'LIVE_MARKDOWN_LIVE_COMPONENT_DENIED');
});
