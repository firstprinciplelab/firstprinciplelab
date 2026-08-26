'use strict';

import { Router } from '#Router';
import ProjectDashboard from '../../../../app/Live/ProjectDashboard.js';
Router.live('/examples/live-component-tree-v5', ProjectDashboard, {
  name: 'examples.live-component-tree-v5',
  page: true,
  sdspa: true,
  title: 'RawNode Live v5 Component Trees',
  room: 'public.examples.live-component-tree-v5',
  props: {
    projectId: 'rawnode-live',
    title: 'RawNode Live v5 Phase 1',
  },
});
