'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '#live';
import LiveTestCase from '#live-testing/LiveTestCase.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';
import WorkshopCounter from '../app/Http/Live/WorkshopCounter.js';
import WorkshopTodos from '../app/Http/Live/WorkshopTodos.js';

test('workshop counter and todo flows execute through the canonical runtime', async () => {
  const app = new FakeApp({ view: createView({
    'live.workshop.counter': ({ count }) => `<output>${count}</output>`,
    'live.workshop.todos': ({ todos }) => `<ul>${todos.map((todo) => `<li>${todo.title}</li>`).join('')}</ul>`,
  }) });
  const runtime = new LiveRuntime(app, { secret: 'workshop-test-secret', actions: { explicit: true } });
  runtime.register('workshop-counter', WorkshopCounter);
  runtime.register('workshop-todos', WorkshopTodos);
  app.instance('live', runtime);
  try {
    const counter = await LiveTestCase.mount(app, 'workshop-counter', { count: 2, step: 3 });
    await counter.call('increment');
    counter.assertState({ count: 5 });
    const todos = await LiveTestCase.mount(app, 'workshop-todos');
    await todos.call('add', ['Ship the handbook']);
    assert.equal(todos.state().todos[0].title, 'Ship the handbook');
  } finally { await runtime.close(); }
});
