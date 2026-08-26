'use strict';

import ReactiveOverview from "#app/Sdspa/Pages/Reactive/Overview.js";
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerReactiveOverviewSdspaRoute(router) {
  return registerSdspaPage(router, ReactiveOverview);
}
