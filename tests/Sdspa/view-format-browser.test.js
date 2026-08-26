'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { ResponseParser } from '../../resources/assets/js/sdspa/protocol/ResponseParser.js';

function withLocation(callback) {
  const prior = globalThis.location;
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: new URL('http://rawnode.local/current'),
  });

  try {
    return callback();
  } finally {
    if (prior === undefined) delete globalThis.location;
    else Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: prior,
    });
  }
}

function page(overrides = {}) {
  return {
    protocol: 3,
    id: 'account',
    url: 'http://rawnode.local/account',
    target: '#app',
    layoutTarget: '#rn-layout',
    layout: {
      key: 'layouts.app',
      target: '#rn-layout',
      pageTarget: '#app',
    },
    html: '<h1>Account</h1>',
    ...overrides,
  };
}

test('the browser protocol retains the canonical server view format', () => {
  withLocation(() => {
    const parser = new ResponseParser();
    assert.equal(parser.normalize(page({ format: 'md' })).format, 'markdown');
    assert.equal(parser.normalize(page({ format: 'docs' })).format, 'docs');
    assert.equal(parser.normalize(page({ view: 'pages.account.md' })).format, 'markdown');
    assert.equal(parser.normalize(page({ view: 'pages.account' })).format, 'rnv');
  });
});

test('the browser protocol rejects an unsupported server view format', () => {
  withLocation(() => {
    const parser = new ResponseParser();
    assert.throws(
      () => parser.normalize(page({ format: 'pdf' })),
      (error) => error?.code === 'SDSPA_VIEW_FORMAT_UNSUPPORTED',
    );
  });
});
