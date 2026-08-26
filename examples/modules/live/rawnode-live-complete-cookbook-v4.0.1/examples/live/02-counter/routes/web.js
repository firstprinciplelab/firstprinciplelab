'use strict';
import Router from '#Router';
import Counter from '../app/Http/Live/Counter.js';

Router.live('/examples/live/counter', Counter, {
  name: 'examples.live.counter',
  page: true,
  sdspa: true,
  title: 'RawNode Live Counter',
  room: 'public.examples.counter',
  props: { count: 0, step: 1 },
});
