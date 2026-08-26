'use strict';
import { environmentPolicyMiddleware } from '../execution/CommandPipeline.js';
export class EnforceEnvironmentPolicy {
  constructor(environments = []) { this.middleware = environmentPolicyMiddleware(environments); }
  handle(context, next) { return this.middleware(context, next); }
}
export default EnforceEnvironmentPolicy;
