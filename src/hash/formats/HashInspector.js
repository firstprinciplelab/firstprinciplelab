'use strict';

import { UniversalHashInspector } from './UniversalHashInspector.js';

/** Backward-compatible name used by the enterprise runtime. */
export class HashInspector extends UniversalHashInspector {
  constructor(options = {}) {
    super({
      phc: options.phc || options.phcCodec,
      legacy: options.legacy || options.legacyCodec,
      limits: options.limits,
    });
  }
}

export default HashInspector;
