'use strict';
import { confirmationMiddleware } from '../execution/CommandPipeline.js';
export class ConfirmDestructiveOperation {
  constructor(options = {}) { this.middleware = confirmationMiddleware(options); }
  handle(context, next) { return this.middleware(context, next); }
}
export default ConfirmDestructiveOperation;
