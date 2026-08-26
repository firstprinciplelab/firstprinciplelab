'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import LifecycleProbe from '../app/Http/Live/LifecycleProbe.js';
import { FakeApp } from '#cookbook-tests/FakeApp.js';
test('LiveComponent lifecycle methods have deterministic local order', async () => {
  const trace = [];
  const component = new LifecycleProbe({ app: new FakeApp(), trace, name: 'lifecycle-probe', cid: 'probe-1', secret: 'probe-secret' });
  await component.mount({ value: 2 });
  component.hydrate({ value: 3 });
  await component.hydrated();
  const ctx = { action: 'touch' };
  await component.beforeAction(ctx); component.touch(); await component.afterAction(ctx);
  await component.rendering({}); await component.rendered({}); component.dehydrate(); await component.dehydrateHook(component.state); await component.destroy();
  assert.deepEqual(trace, ['construct','mount:before','boot','mount:after','hydrate','hydrated','beforeAction:touch','handler:touch','afterAction:touch','rendering','rendered','dehydrateHook','destroy']);
  assert.deepEqual(component.takeBrowserEvents(), [{ event: 'probe:touched', data: { value: 4 } }]);
});
