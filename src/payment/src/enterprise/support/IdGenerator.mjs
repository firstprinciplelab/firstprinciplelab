'use strict';

import { randomUUID } from 'node:crypto';

export class IdGenerator {
  constructor(options = {}) {
    this.randomUUID = options.randomUUID || randomUUID;
    this.nodeId = options.nodeId || process.env.NODE_ID || `pid-${process.pid}`;
  }

  generate(prefix = '') {
    return `${prefix}${this.randomUUID()}`;
  }

  correlation(prefix = 'pay_') {
    return `${prefix}${this.nodeId}_${Date.now().toString(36)}_${this.randomUUID()}`;
  }
}

export default IdGenerator;
