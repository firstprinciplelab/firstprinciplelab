'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class MarkdownComponent extends LiveComponent {
  static key = 'markdown-example';
  static view = {
    name: 'live.markdown-example',
    format: 'markdown',
    trust: 'application',
    options: { toc: true, tocDepth: 2, components: true },
  };
}


test('Markdown adapter delegates source resolution and compilation to RawNode View', async () => {
  const calls = [];
  const view = {
    async compileMarkdown(name, data, options) {
      calls.push({ name, data, options });
      return {
        html: `<h1 id="count">Count ${data.count}</h1>`,
        markdown: `# Count ${data.count}`,
        title: `Count ${data.count}`,
        meta: { title: `Count ${data.count}` },
        toc: [{ id: 'count', text: `Count ${data.count}`, level: 1 }],
        filePath: '/private/application/resources/views/live/markdown-example.md',
      };
    },
    async renderComponent(name, props, slots, slot) {
      return `<view-component data-name="${name}">${slot || ''}</view-component>`;
    },
  };
  const renderer = new LiveViewRenderer({ view, production: false });
  const component = new MarkdownComponent({ view, viewRenderer: renderer });
  component.state = { count: 4 };
  component.publicProps = { title: 'Example' };

  const result = await renderer.render(component);
  assert.match(result.html, /Count 4/);
  assert.equal(result.title, 'Count 4');
  assert.equal(result.toc.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'live.markdown-example');
  assert.equal(calls[0].data.count, 4);
  assert.equal(calls[0].data.$component, undefined);
  assert.equal(typeof calls[0].data.liveMarkdownChild, 'function');
  assert.equal(calls[0].options.toc, true);
  assert.equal(calls[0].options.tocDepth, 2);
  assert.equal(calls[0].options.renderComponent, undefined);
});


test('tenant and untrusted trust profiles disable executable embedded components', async () => {
  const view = { async compileMarkdown(_name, _data, options) { return { html: String(options.components), markdown: '' }; } };
  const renderer = new LiveViewRenderer({ view, production: false });

  for (const trust of ['tenant', 'untrusted']) {
    class Restricted extends LiveComponent {}
    Restricted.view = { name: 'tenant.content', format: 'markdown', trust, options: { components: true } };
    const component = new Restricted({ view, viewRenderer: renderer });
    component.state = {};
    const result = await renderer.render(component);
    assert.equal(result.html, 'false');
  }
});
