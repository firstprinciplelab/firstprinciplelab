'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isInertDataScriptElement,
  sanitizeFragment,
} from '../../resources/assets/js/sdspa/support/dom.js';

class FakeNode {
  constructor(tagName, attributes = {}) {
    this.tagName =
      String(tagName).toUpperCase();

    this.values =
      new Map(
        Object.entries(attributes),
      );

    this.removed = false;
  }

  get attributes() {
    return [...this.values]
      .map(([name, value]) => ({
        name,
        value,
      }));
  }

  hasAttribute(name) {
    return this.values.has(name);
  }

  getAttribute(name) {
    return this.values.get(name) ?? null;
  }

  removeAttribute(name) {
    this.values.delete(name);
  }

  remove() {
    this.removed = true;
  }
}

class FakeRoot {
  constructor(nodes) {
    this.nodes = nodes;
  }

  querySelectorAll() {
    return this.nodes;
  }
}

test(
  'browser sanitizer preserves inert data scripts only',
  () => {
    const plain = new FakeNode(
      'script',
      {
        type: 'text/plain',
        onclick: 'alert(1)',
      },
    );

    const json = new FakeNode(
      'script',
      {
        type: 'application/json',
      },
    );

    const module = new FakeNode(
      'script',
      {
        type: 'module',
      },
    );

    const inline = new FakeNode(
      'script',
    );

    const externalPlain = new FakeNode(
      'script',
      {
        type: 'text/plain',
        src: '/payload.txt',
      },
    );

    const root = new FakeRoot([
      plain,
      json,
      module,
      inline,
      externalPlain,
    ]);

    sanitizeFragment(root);

    assert.equal(
      isInertDataScriptElement(plain),
      true,
    );

    assert.equal(plain.removed, false);
    assert.equal(json.removed, false);

    assert.equal(
      plain.hasAttribute('onclick'),
      false,
    );

    assert.equal(module.removed, true);
    assert.equal(inline.removed, true);
    assert.equal(externalPlain.removed, true);
  },
);