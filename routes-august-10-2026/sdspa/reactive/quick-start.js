'use strict';

import ReactiveQuickStart from "#app/Sdspa/Pages/Reactive/QuickStart.js";
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerReactiveQuickStartSdspaRoute(router) {
  return registerSdspaPage(router, ReactiveQuickStart);
}
