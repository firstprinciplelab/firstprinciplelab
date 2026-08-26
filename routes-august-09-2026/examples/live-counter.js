'use strict';

// routes/examples/live-counter.js

import Counter from '../../app/Http/Live/Counter.js';

const ROOM = 'examples.live-counter';
const PROPS = Object.freeze({
  count: 5,
  step: 1,
  min: -100,
  max: 100,
  resetTo: 5,
  title: 'RawNode Live Counter',
});

/**
 * Register both a normal full-page Live route and an optional Live SDSPA route.
 */
export function registerLiveCounterRoutes(Router) {
  Router.live('/examples/live-counter', Counter, {
    name: 'counter',
    page: true,
    mode: 'page',
    layout: 'layouts.live.app',
    title: 'RawNode Live Counter',
    room: ROOM,
    props: PROPS,
    target: '#app',
    morph: true,
    preserveScroll: true,
    head: '<link rel="stylesheet" href="/assets/css/examples/live-counter.css" data-rn-head>',
    pageData: {
      appName: 'RawNode',
      description: 'A server-authoritative RawNode Live Counter example.',
    },
  });

  Router.live('/examples/live-counter/sdspa', Counter, {
    name: 'counter',
    page: true,
    mode: 'sdspa',
    layout: 'layouts.live.spa',
    title: 'RawNode Live Counter · SDSPA',
    room: ROOM,
    props: PROPS,
    target: '#app',
    layoutTarget: '#rn-layout',
    morph: true,
    preserveScroll: true,
    titleStrategy: 'server',
    head: '<link rel="stylesheet" href="/assets/css/examples/live-counter.css" data-rn-head>',
    pageData: {
      appName: 'RawNode',
      description: 'A server-authoritative RawNode Live Counter in the Live SDSPA shell.',
    },
  });

  return Router;
}

export default registerLiveCounterRoutes;
