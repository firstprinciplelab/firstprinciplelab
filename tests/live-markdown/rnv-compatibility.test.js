'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class LegacyComponent extends LiveComponent {
  static view = 'live.legacy';
}


test('RNV adapter preserves the exact legacy render-data authority and object references', async () => {
  const captured = [];
  const view = {
    async render(name, data, options) {
      captured.push({ name, data, options });
      return `${data.title}:${data.count}`;
    },
  };
  const renderer = new LiveViewRenderer({ view, production: false });
  const component = new LegacyComponent({ view, viewRenderer: renderer });
  component.publicProps = { title: 'Counter', count: 1 };
  component.state = { count: 8 };
  component.error('count', 'Example');

  const html = await component.renderInner();
  assert.equal(html, 'Counter:8');
  assert.equal(captured.length, 1);
  assert.equal(captured[0].name, 'live.legacy');
  assert.equal(captured[0].data.count, 8);
  assert.equal(captured[0].data.$props, component.publicProps);
  assert.equal(captured[0].data.$state, component.state);
  assert.equal(captured[0].data.$component, component);
  assert.deepEqual(captured[0].data.$errors, { count: 'Example' });
});
