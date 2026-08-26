'use strict';

import { Router } from '#Router';

import NestedRnvSimpleParent from '../../../app/Live/Examples/Nested/NestedRnvSimpleParent.js';
import NestedRnvDashboard from '../../../app/Live/Examples/Nested/NestedRnvDashboard.js';

Router.live(
  '/examples/live-nested-rnv/basic',
  NestedRnvSimpleParent,
  {
    name: 'examples.live-nested-rnv.basic',
    page: true,
    sdspa: true,
    title: 'Basic Nested RawNode Live Components',

    props: {
      title: 'Basic Nested RawNode Live Components',
    },
  },
);

Router.live(
  '/examples/live-nested-rnv/communication',
  NestedRnvDashboard,
  {
    name: 'examples.live-nested-rnv.communication',
    page: true,
    sdspa: true,
    title: 'Nested RawNode Live Communication',
    room: 'public.examples.nested-rnv',

    pageModules: [
      '/assets/js/pages/nested-live-communication.js',
    ],

    props: {
      projectId: 'rawnode-live',
      title: 'Nested RawNode Live Communication',
    },
  },
);
