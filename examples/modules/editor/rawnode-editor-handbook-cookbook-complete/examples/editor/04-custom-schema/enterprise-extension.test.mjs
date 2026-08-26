'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionRegistry } from '../_support/enterprise-source.js';

test('enterprise extension registry rejects duplicate contribution ownership', () => {
  const registry = new ExtensionRegistry();
  registry.register({ name: 'acme.one', nodes: [{ name: 'acme.shared' }] });
  registry.register({ name: 'acme.two', nodes: [{ name: 'acme.shared' }] });
  assert.throws(() => registry.compile(), (error) => error?.name === 'EditorExtensionError');
});
