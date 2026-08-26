'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '#live';
import GreetingCard from '../app/Http/Live/GreetingCard.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';
test('runtime renders a registered component with initial props', async () => {
  const app = new FakeApp({ view: createView({ 'live.greeting-card': ({ name }) => `<h2>Hello, ${name}!</h2>` }) });
  const runtime = new LiveRuntime(app, { secret: 'rendering-secret' });
  runtime.register('greeting-card', GreetingCard);
  try { const html = await runtime.renderComponent('greeting-card', { name: 'Cookbook' }, { cid: 'greeting-1' }); assert.match(html, /Hello, Cookbook!/); assert.match(html, /raw-signature=/); }
  finally { await runtime.close(); }
});
