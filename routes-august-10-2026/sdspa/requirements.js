'use strict';

import Requirements from "#app/Sdspa/Pages/Requirements.js";
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerRequirementsSdspaRoute(router) {
  return registerSdspaPage(router, Requirements);
}
