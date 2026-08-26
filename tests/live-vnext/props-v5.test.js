'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LivePropError,
  LivePropsResolver,
  prop,
  livePropsRevision,
} from '../../src/live/src/components/LiveProps.js';

class ContractComponent {
  static props = {
    projectId: prop('string').required().immutable(),
    title: prop('string').default('').maxBytes(64),
    readonly: prop('boolean').default(false),
    count: prop('integer').default(0).modelable(),
    token: prop('string').required().sensitive(),
    status: { type: ['string', 'number'], alias: 'state' },
    owner: prop('string').validate((value) => value.startsWith('user:') || 'owner must use user: prefix'),
  };
}

test('typed props resolve, coerce, default, alias, and split public/protected values', async () => {
  const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
  const result = await resolver.resolve(ContractComponent, {
    projectId: 42,
    readonly: 'yes',
    count: '7.9',
    token: 'server-secret',
    state: 200,
    owner: 'user:7',
  });

  assert.deepEqual({ ...result.props }, {
    projectId: '42',
    title: '',
    readonly: true,
    count: 7,
    token: 'server-secret',
    status: 200,
    owner: 'user:7',
  });
  assert.equal(result.publicProps.token, undefined);
  assert.equal(result.protectedProps.token, 'server-secret');
  assert.deepEqual(result.sensitive, ['token']);
  assert.equal(result.schema.modelable, 'count');
  assert.equal(result.revision, livePropsRevision(result.props));
  assert.equal(Object.isFrozen(result.props), true);
});

test('required props fail closed', async () => {
  const resolver = new LivePropsResolver({ production: true });
  await assert.rejects(
    resolver.resolve(ContractComponent, { projectId: 'p1' }),
    (error) => error instanceof LivePropError && error.code === 'LIVE_PROP_REQUIRED' && error.prop === 'token',
  );
});

test('unknown props are rejected in production strict policy', async () => {
  const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
  await assert.rejects(
    resolver.resolve(ContractComponent, { projectId: 'p1', token: 'x', extra: true }),
    (error) => error.code === 'LIVE_PROP_UNKNOWN' && error.prop === 'extra',
  );
});

test('legacy components preserve undeclared props', async () => {
  class Legacy {}
  const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
  const result = await resolver.resolve(Legacy, { anything: { nested: true } });
  assert.deepEqual(result.props, { anything: { nested: true } });
  assert.equal(result.schema.declared, false);
});

test('custom prop validation surfaces a stable error', async () => {
  const resolver = new LivePropsResolver({ production: true });
  await assert.rejects(
    resolver.resolve(ContractComponent, { projectId: 'p1', token: 'x', owner: 'wrong' }),
    (error) => error.code === 'LIVE_PROP_VALIDATION_FAILED' && error.message === 'owner must use user: prefix',
  );
});

test('immutable props reject reconciliation changes while preserving local child state contract', async () => {
  const resolver = new LivePropsResolver({ production: true });
  await assert.rejects(
    resolver.reconcile(
      ContractComponent,
      { projectId: 'p1', token: 'x', count: 1 },
      { projectId: 'p2', token: 'x', count: 1 },
    ),
    (error) => error.code === 'LIVE_PROP_IMMUTABLE' && error.prop === 'projectId',
  );
});

test('reconciliation reports actual changes and ignores stable values', async () => {
  const resolver = new LivePropsResolver({ production: true });
  const result = await resolver.reconcile(
    ContractComponent,
    { projectId: 'p1', token: 'x', count: 1, title: 'A' },
    { projectId: 'p1', token: 'x', count: 2, title: 'A' },
  );
  assert.equal(result.changed, true);
  assert.deepEqual(result.changes.map((change) => change.name), ['count']);
});

test('sensitive props never appear in the public projection', async () => {
  const resolver = new LivePropsResolver({ production: true });
  const result = await resolver.resolve(ContractComponent, { projectId: 'p1', token: 'top-secret' });
  assert.equal(JSON.stringify(result.publicProps).includes('top-secret'), false);
  assert.equal(result.publicRevision, livePropsRevision(result.publicProps));
});

test('prop byte limits are enforced', async () => {
  const resolver = new LivePropsResolver({ production: true });
  await assert.rejects(
    resolver.resolve(ContractComponent, { projectId: 'p1', token: 'x', title: 'x'.repeat(128) }),
    (error) => error.code === 'LIVE_PROP_BYTES_LIMIT' && error.prop == null,
  );
});

test('prop depth and unsafe key protections are enforced', async () => {
  class Deep { static props = { value: prop('object').maxDepth(2) }; }
  const resolver = new LivePropsResolver({ production: true });
  await assert.rejects(
    resolver.resolve(Deep, { value: { a: { b: { c: true } } } }),
    (error) => error.code === 'LIVE_PROP_DEPTH_LIMIT',
  );
  const malicious = Object.create(null);
  malicious.__proto__ = 'pollute';
  await assert.rejects(
    resolver.resolve(Deep, { value: malicious }),
    (error) => error.code === 'LIVE_PROP_PATH_UNSAFE',
  );
});

test('async defaults, coercers, validators, and serializers are supported', async () => {
  class AsyncProps {
    static props = {
      value: prop('integer')
        .default(async () => '4')
        .coerce(async (input) => Number(input) + 1)
        .validate(async (input) => input === 5)
        .serialize(async (input) => input),
    };
  }
  const resolver = new LivePropsResolver({ production: true });
  const result = await resolver.resolve(AsyncProps, {});
  assert.equal(result.props.value, 5);
});

test('only one default modelable prop is allowed', () => {
  class Invalid {
    static props = { first: prop('string').modelable(), second: prop('string').modelable() };
  }
  const resolver = new LivePropsResolver({ production: true });
  assert.throws(
    () => resolver.compile(Invalid),
    (error) => error.code === 'LIVE_PROP_MODELABLE_MULTIPLE',
  );
});

test('prop count and nested object key limits are independently bounded', async () => {
  class BoundedProps {
    static props = {
      first: prop('object'),
      second: prop('string'),
    };
  }

  await assert.rejects(
    () => new LivePropsResolver({ maxProps: 1, maxKeys: 16 }).resolve(BoundedProps, { first: {}, second: 'two' }),
    (error) => error.code === 'LIVE_PROPS_LIMIT',
  );

  await assert.rejects(
    () => new LivePropsResolver({ maxProps: 2, maxKeys: 3 }).resolve(BoundedProps, { first: { a: 1, b: 2, c: 3, d: 4 } }),
    (error) => error.code === 'LIVE_PROP_KEY_LIMIT',
  );

  const snapshot = new LivePropsResolver({ maxProps: 2, maxKeys: 9 }).snapshot();
  assert.equal(snapshot.maxProps, 2);
  assert.equal(snapshot.maxKeys, 9);
});

test('resolver schema caches are isolated per runtime configuration', async () => {
  class SharedSchema {
    static props = { first: prop('string'), second: prop('string') };
  }

  const permissive = new LivePropsResolver({ maxProps: 2 });
  await permissive.resolve(SharedSchema, { first: 'one', second: 'two' });

  await assert.rejects(
    () => new LivePropsResolver({ maxProps: 1 }).resolve(SharedSchema, { first: 'one' }),
    (error) => error.code === 'LIVE_PROPS_LIMIT',
  );
});

test('legacy undeclared prop inputs still honor the configured top-level count limit', async () => {
  class Legacy {}
  await assert.rejects(
    () => new LivePropsResolver({ maxProps: 1 }).resolve(Legacy, { first: 1, second: 2 }),
    (error) => error.code === 'LIVE_PROPS_LIMIT',
  );
});


test('component views receive public props without exposing protected props', async () => {
  const { LiveComponent } = await import('../../src/live/src/components/LiveComponent.js');
  class ViewPropsComponent extends LiveComponent {
    static view = 'live.view-props';
    static props = {
      title: prop('string').required(),
      token: prop('string').required().sensitive(),
    };
  }
  const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
  const resolution = await resolver.resolve(ViewPropsComponent, { title: 'Public title', token: 'private-token' });
  let rendered;
  const component = new ViewPropsComponent({
    view: {
      async render(name, data) { rendered = { name, data }; return '<p>ok</p>'; },
    },
  });
  component._setResolvedProps(resolution);
  await component.mount({ count: 1 });
  assert.equal(await component.renderInner(), '<p>ok</p>');
  assert.equal(rendered.name, 'live.view-props');
  assert.equal(rendered.data.title, 'Public title');
  assert.equal(rendered.data.$props.title, 'Public title');
  assert.equal(rendered.data.token, undefined);
  assert.equal(rendered.data.$props.token, undefined);
  assert.equal(rendered.data.$component.protectedProps.token, 'private-token');
  assert.equal(JSON.stringify({ ...rendered.data, $component: undefined }).includes('private-token'), false);
});
