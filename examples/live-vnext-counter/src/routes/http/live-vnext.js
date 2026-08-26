'use strict';

import Router from '#routes/http/Router.js';
import CounterVNext from '#app/Live/CounterVNext.js';

Router.live('/examples/live-vnext-counter', CounterVNext, {
  name: 'examples.live-vnext-counter',
  page: true,
  sdspa: true,
  title: 'RawNode Live vNext Counter',
  room: 'public.examples.counter',
  props: { count: 0, step: 1 },
});
