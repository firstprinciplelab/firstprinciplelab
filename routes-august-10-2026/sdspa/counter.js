'use strict';

import Counter from '#app/Sdspa/Pages/Counter.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerCounterSdspaRoute(router) {
  return registerSdspaPage(router, Counter);
}
