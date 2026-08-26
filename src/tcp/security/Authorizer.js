'use strict';
import { TcpAuthorizationError } from '../errors/TcpError.js';

export class Authorizer {
  constructor(options = {}) { this.resolver = options.resolver || options.authorize || null; this.defaultAllow = options.defaultAllow === true; }
  async allows(action, subject, context = {}) {
    if (!this.resolver) return this.defaultAllow;
    return !!(await this.resolver(action, subject, context));
  }
  async authorize(action, subject, context = {}) {
    if (!(await this.allows(action, subject, context))) throw new TcpAuthorizationError(`Not authorized for ${action}`, { event: context.event, route: context.route });
    return true;
  }
}
export default Authorizer;
