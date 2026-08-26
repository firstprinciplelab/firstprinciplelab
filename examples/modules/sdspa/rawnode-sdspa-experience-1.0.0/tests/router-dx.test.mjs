'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from './fixtures/router/Router.js';

function appWithManager(capture) {
  return {
    resolve(key) {
      if (key === 'sdspa.manager' || key === 'sdspa') {
        return {
          async renderRoute(input) {
            capture.push(input);
            return { ok: true, route: input.routePath, options: input.options };
          },
        };
      }
      return null;
    },
  };
}

test('one route and one view use the fluent happy path without shell boilerplate', async () => {
  const router = new Router();
  const calls = [];

  router
    .sdspa('/about', 'about')
    .title('About')
    .data({ greeting: 'Hello' })
    .authorize(true)
    .name('about');

  const route = router.routes[0];
  assert.equal(route.path, '/about');
  assert.equal(route.name, 'about');
  assert.equal(route._sdspaOptions.title, 'About');
  assert.deepEqual(route._sdspaOptions.props, { greeting: 'Hello' });
  assert.equal(Object.hasOwn(route._sdspaOptions, 'target'), false);
  assert.equal(Object.hasOwn(route._sdspaOptions, 'layoutTarget'), false);
  assert.equal(Object.hasOwn(route._sdspaOptions, 'buildId'), false);

  const result = await route.handler({ app: appWithManager(calls) }, {});
  assert.equal(result.route, '/about');
  assert.equal(calls[0].route, route);
  assert.equal(calls[0].options.name, 'about');
});

test('application-aware groups propagate full paths, names, and inherited defaults', async () => {
  const router = new Router();
  const calls = [];

  router.sdspaGroup('docs', {
    prefix: '/docs',
    name: 'docs',
    shell: 'docs',
    morph: false,
    cache: { ttlMs: 5_000 },
  }, (group) => {
    group
      .sdspa('/overview', 'docs.overview')
      .title('Overview')
      .name('overview');
  });

  const route = router.routes[0];
  assert.equal(route.path, '/docs/overview');
  assert.equal(route.name, 'docs.overview');
  assert.equal(route.meta.sdspaApplication, 'docs');
  assert.equal(route.meta.sdspaDefaults.shell, 'docs');
  assert.equal(route.meta.sdspaDefaults.morph, false);
  assert.equal(route.meta.sdspaDefaults.cache.ttlMs, 5_000);

  await route.handler({ app: appWithManager(calls) }, {});
  assert.equal(calls[0].routePath, '/docs/overview');
  assert.equal(calls[0].options.title, 'Overview');
});

test('Router.spa, Router.sdspa, and Router.liveSpa remain compatible aliases', () => {
  const router = new Router();
  router.spa('/one', 'one');
  router.sdspa('/two', 'two');
  router.liveSpa('/three', class Three {});

  assert.equal(router.routes.length, 3);
  assert.equal(router.routes[0].meta.sdspa, true);
  assert.equal(router.routes[1].meta.sdspa, true);
  assert.equal(router.routes[2].meta.live, true);
  assert.equal(router.routes[2]._sdspaOptions.adapter, 'live');
});

test('RouteRegistrar exposes SDSPA methods under prefixes', () => {
  const router = new Router();
  router.prefix('/admin').name('admin').sdspa('/reports', 'reports').title('Reports').name('reports');
  const route = router.routes[0];
  assert.equal(route.path, '/admin/reports');
  assert.equal(route.name, 'admin.reports');
  assert.equal(route._sdspaOptions.title, 'Reports');
});
