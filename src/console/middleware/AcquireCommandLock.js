'use strict';
import { lockMiddleware } from '../execution/CommandPipeline.js';
export class AcquireCommandLock {
  constructor(options = {}) { this.middleware = lockMiddleware(options); }
  handle(context, next) { return this.middleware(context, next); }
}
export default AcquireCommandLock;
