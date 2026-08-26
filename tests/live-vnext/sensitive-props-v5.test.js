'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { LiveRuntime } from '../../src/live/src/server/LiveRuntime.js';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { prop } from '../../src/live/src/components/LiveProps.js';

class SensitiveDefaultComponent extends LiveComponent {
  static key = 'sensitive-default';
  static props = {
    title: prop('string').default('Untitled'),
    serverSecret: prop('string').required().sensitive(),
  };

  static observed = null;

  async mount(publicProps = {}) {
    SensitiveDefaultComponent.observed = {
      publicProps: { ...publicProps },
      protectedSecret: this.protectedProps.serverSecret,
    };
    await super.mount(publicProps);
  }

  async renderInner() {
    return `<p>${this.props.title}</p>`;
  }
}

function makeApp(treeEnabled) {
  return {
    resolve(key) {
      if (key === 'config') {
        return {
          get(name) {
            if (name === 'live') return {
              secret: 'sensitive-props-test-secret-123456789',
              tree: { enabled: treeEnabled, strictKeys: true },
              props: { unknown: 'error' },
            };
            if (name === 'app.env') return 'test';
            return undefined;
          },
        };
      }
      if (key === 'view') return null;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      return null;
    },
  };
}

function decodeAttribute(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function attribute(html, name) {
  const match = String(html).match(new RegExp(`${name}="([^"]*)"`));
  return match ? decodeAttribute(match[1]) : null;
}

for (const treeEnabled of [true, false]) {
  test(`declared sensitive props never enter default public state when tree.enabled=${treeEnabled}`, async () => {
    SensitiveDefaultComponent.observed = null;
    const runtime = new LiveRuntime(makeApp(treeEnabled), {
      secret: 'sensitive-props-test-secret-123456789',
      identityResolver: () => ({ userId: 'user-1', tenantId: 'tenant-1' }),
    });
    runtime.register('sensitive-default', SensitiveDefaultComponent);

    const secret = 'server-only-value-that-must-never-cross-the-browser-boundary';
    const html = await runtime.renderComponent('sensitive-default', {
      title: 'Visible title',
      serverSecret: secret,
    }, { cid: 'sensitive:1', treeId: 'tree:sensitive:1' });

    assert.deepEqual(SensitiveDefaultComponent.observed, {
      publicProps: { title: 'Visible title' },
      protectedSecret: secret,
    });
    assert.equal(html.includes(secret), false);

    const data = JSON.parse(attribute(html, 'raw-data'));
    const snapshot = JSON.parse(attribute(html, 'raw-snapshot'));
    assert.equal(data.serverSecret, undefined);
    assert.equal(snapshot.data?.serverSecret, undefined);
    assert.equal(snapshot.props?.serverSecret, undefined);
    assert.equal(snapshot.props?.title, 'Visible title');

    await runtime.close();
  });
}
