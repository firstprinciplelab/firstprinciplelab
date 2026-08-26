'use strict';
import { BootProfileResolver, bootProfileMiddleware } from '../execution/BootProfileResolver.js';
export class ResolveBootProfile {
  constructor(options = {}) {
    this.resolver = options.resolver || new BootProfileResolver(options);
    this.middleware = bootProfileMiddleware(this.resolver);
  }
  handle(context, next) { return this.middleware(context, next); }
}
export default ResolveBootProfile;
