'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  defineRoutes,
  invokeRouteModuleRegistrar,
  resolveRouteModuleRegistrar,
} from '../../src/routes/core/RouteModule.js';

test('auto policy skips a class default export', async () => {
  class RouterFacade {}

  const resolved = resolveRouteModuleRegistrar({
    default: RouterFacade,
  });

  assert.equal(resolved.handler, null);
  assert.equal(resolved.mode, 'side-effect');
  assert.equal(resolved.reason, 'default-export-is-class');
});

test('auto policy skips a callable proxy around a facade class', async () => {
  class Facade {
    static getAccessor() { return 'router'; }
    static resolveFacadeInstance() { return null; }
    static setApplication() {}
  }

  const Router = new Proxy(Facade, {});

  const result = await invokeRouteModuleRegistrar({
    default: Router,
  });

  assert.deepEqual(result, {
    invoked: false,
    exportName: 'default',
    mode: 'side-effect',
    reason: 'default-export-is-facade',
  });
});

test('auto policy preserves historical plain default registrars', async () => {
  const calls = [];

  const result = await invokeRouteModuleRegistrar({
    default(context, metadata) {
      calls.push({ context, metadata });
    },
  }, {
    context: { id: 'manager' },
    protocol: 'http',
    source: 'routes/web.js',
  });

  assert.equal(result.invoked, true);
  assert.equal(result.mode, 'legacy-default-registrar');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].context.id, 'manager');
  assert.equal(calls[0].metadata.protocol, 'http');
});

test('explicit policy invokes only explicitly marked default registrars', async () => {
  let implicitCalls = 0;
  let explicitCalls = 0;

  const implicit = await invokeRouteModuleRegistrar({
    default() { implicitCalls++; },
  }, {
    defaultExportPolicy: 'explicit',
  });

  const explicit = await invokeRouteModuleRegistrar({
    default: defineRoutes(() => { explicitCalls++; }),
  }, {
    defaultExportPolicy: 'explicit',
  });

  assert.equal(implicit.invoked, false);
  assert.equal(implicit.reason, 'default-registrar-not-explicit');
  assert.equal(implicitCalls, 0);
  assert.equal(explicit.invoked, true);
  assert.equal(explicit.mode, 'explicit-default-registrar');
  assert.equal(explicitCalls, 1);
});

test('named registerRoutes is an explicit registrar', async () => {
  let calls = 0;

  const result = await invokeRouteModuleRegistrar({
    registerRoutes() { calls++; },
  }, {
    defaultExportPolicy: 'explicit',
  });

  assert.equal(result.invoked, true);
  assert.equal(result.exportName, 'registerRoutes');
  assert.equal(result.mode, 'named-registrar');
  assert.equal(calls, 1);
});
