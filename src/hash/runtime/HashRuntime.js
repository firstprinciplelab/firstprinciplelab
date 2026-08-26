'use strict';

import { HashManager } from './HashManager.js';

/**
 * Compatibility name retained for integrations created during the enterprise
 * runtime transition. It is now the same canonical engine as HashManager.
 */
export class HashRuntime extends HashManager {}

export default HashRuntime;
