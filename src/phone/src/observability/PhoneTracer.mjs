'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { createId } from '../support/utilities.mjs';

export class PhoneTracer {
  constructor() { this.storage = new AsyncLocalStorage(); }
  context() { return this.storage.getStore() || null; }
  run(context, callback) { return this.storage.run({ traceId: context?.traceId || createId('trace'), ...context }, callback); }
}

export default PhoneTracer;
