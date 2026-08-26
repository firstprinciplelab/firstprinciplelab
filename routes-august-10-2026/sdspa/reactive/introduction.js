'use strict';

import ReactiveIntroduction from "#app/Sdspa/Pages/Reactive/Introduction.js";
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerReactiveIntroductionSdspaRoute(router) {
  return registerSdspaPage(router, ReactiveIntroduction);
}
