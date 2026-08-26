'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { Router } from '../../src/routes/http/Router.js';
import { RouteRegistrar } from '../../src/routes/http/routing/RouteRegistrar.js';

function last(router) {
  return router.routes[router.routes.length - 1];
}

test('Router.spa records the canonical SDSPA format metadata', () => {
  const router = new Router();
  router.spa('/account', 'pages.account', {
    format: 'markdown',
    layout: 'layouts.app',
  });

  assert.equal(last(router).meta.sdspa, true);
  assert.equal(last(router).meta.sdspaFormat, 'markdown');
  assert.equal(last(router).meta.sdspaLayout, 'layouts.app');
});


test('unrelated route type metadata is not mislabeled as a view format', () => {
  const router = new Router();
  router.spa('/typed', 'pages.typed', { type: 'page' });
  assert.equal(last(router).meta.sdspaFormat, null);
});

test('readable Markdown and Docs aliases compile to Router.sdspa', () => {
  const router = new Router();
  router.markdownSpa('/account', 'pages.account');
  assert.equal(last(router).meta.sdspaFormat, 'markdown');

  router.docsSpa('/guide', 'docs.guide');
  assert.equal(last(router).meta.sdspaFormat, 'docs');
});

test('RouteRegistrar exposes the format-aware route helpers', () => {
  const router = new Router();
  const registrar = new RouteRegistrar(router, { prefix: '/app' });
  registrar.markdownSpa('/about', 'pages.about');
  assert.equal(last(router).path, '/app/about');
  assert.equal(last(router).meta.sdspaFormat, 'markdown');
});
