'use strict';

import { Hash as FocusedHash } from '../runtime/Hash.js';
import { HashManager as RuntimeHashManager } from '../runtime/HashManager.js';

/**
 * Historical focused Hash class. Its default policy remains focused-v1.
 */
export class Hash extends FocusedHash {}

/**
 * Enterprise-first manager. This class is additive and defaults to the
 * versioned balanced profile plus canonical-v2 object encoding.
 */
export class HashManager extends RuntimeHashManager {
  constructor(options = {}) {
    super({
      ...options,
      profile: options.profile || 'balanced',
      canonical: {
        defaultVersion: 'canonical-v2',
        ...(options.canonical || {}),
      },
    });
  }
}

export { HashScope } from '../runtime/HashScope.js';
export default Hash;
