'use strict';

// resources/assets/js/app/index.js
import { createFrontendApplication } from './Application.js';

const BOOT_KEY = Symbol.for('rawnode.frontend.application');

if (!globalThis[BOOT_KEY]) {
  globalThis[BOOT_KEY] = createFrontendApplication();
}

export const frontend = globalThis[BOOT_KEY];

await frontend.boot();

export default frontend;
