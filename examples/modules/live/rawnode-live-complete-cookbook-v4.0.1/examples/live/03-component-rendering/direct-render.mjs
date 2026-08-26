'use strict';
import { LiveRuntime } from '#live';
import GreetingCard from './app/Http/Live/GreetingCard.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';

const app = new FakeApp({
  view: createView({
    'live.greeting-card': ({ name }) => `<article><h2>Hello, ${name}!</h2></article>`,
  }),
});
const runtime = new LiveRuntime(app, { secret: 'direct-render-example' });
runtime.register('greeting-card', GreetingCard);
app.instance('live', runtime);
app.live = () => runtime;
app.liveComponent = (name, props = {}, options = {}) => runtime.renderComponent(name, props, options);
try {
  const html = await app.liveComponent('greeting-card', { name: 'Direct application helper' }, { cid: 'direct-card' });
  process.stdout.write(`${html}
`);
} finally {
  await runtime.close();
}
