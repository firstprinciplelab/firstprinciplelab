'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class DocsComponent extends LiveComponent {
  static view = {
    name: 'docs.live.search',
    format: 'docs',
    options: { layout: 'layouts/docs', title: 'Live Search' },
  };
}


test('docs adapter delegates to the canonical RawNode View.renderDocs method', async () => {
  const calls = [];
  const view = {
    async renderDocs(name, data, options) {
      calls.push({ name, data, options });
      return `<main data-docs>${data.query}</main>`;
    },
    async renderComponent() { return ''; },
  };
  const renderer = new LiveViewRenderer({ view });
  const component = new DocsComponent({ view, viewRenderer: renderer });
  component.state = { query: 'router' };

  const result = await renderer.render(component);
  assert.equal(result.html, '<main data-docs>router</main>');
  assert.equal(result.title, 'Live Search');
  assert.equal(calls[0].name, 'docs.live.search');
  assert.equal(calls[0].options.layout, 'layouts/docs');
});
