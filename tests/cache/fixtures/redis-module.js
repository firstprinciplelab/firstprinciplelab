'use strict';

import { MemoryRedis } from '../../../src/cache/testing/MemoryRedis.js';

export class FakeRedis extends MemoryRedis {
  constructor(options = {}) { super(options); this.sharedKey = options.sharedKey || null; }
  duplicate() { return this.share(); }
}

export function createClient(options = {}) {
  return new FakeRedis(options);
}

export default FakeRedis;
