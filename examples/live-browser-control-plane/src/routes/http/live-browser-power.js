'use strict';

import { Router } from '#Router';
import BrowserPowerDemo from '../../../../app/Live/BrowserPowerDemo.js';

Router.live('/examples/live-browser-control-plane', BrowserPowerDemo, {
  name: 'examples.live-browser-control-plane',
  page: true,
  sdspa: true,
  title: 'RawNode Live v4 Browser Control Plane',
  room: 'public.examples.live-browser-control-plane',
  props: { count: 0 },
});
