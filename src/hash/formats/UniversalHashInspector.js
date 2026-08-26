'use strict';

import { PhcCodec } from './PhcCodec.js';
import { LegacyCodec } from './LegacyCodec.js';
import { HashDecodeError } from '../errors/HashError.js';

export class UniversalHashInspector {
  constructor(options = {}) {
    this.phc = options.phc || new PhcCodec(options.limits || {});
    this.legacy = options.legacy || new LegacyCodec(options.limits || {});
  }

  parse(value) {
    if (typeof value !== 'string') throw new HashDecodeError('Password hash record must be a string');
    return value.startsWith('$') ? this.phc.parse(value) : this.legacy.parse(value);
  }

  inspect(value) {
    const parsed = this.parse(value);
    return Object.freeze({
      format: parsed.format,
      algorithm: parsed.algorithm,
      id: parsed.id || null,
      version: parsed.version ?? null,
      params: Object.freeze({ ...parsed.params }),
      metadata: Object.freeze({ ...(parsed.metadata || {}) }),
      saltBytes: parsed.salt.length,
      hashBytes: parsed.hash.length,
    });
  }

  tryInspect(value) {
    try { return { ok: true, value: this.inspect(value), error: null }; }
    catch (error) { return { ok: false, value: null, error }; }
  }
}

export default UniversalHashInspector;
