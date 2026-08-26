'use strict';

import { createSecurityPolicyMiddleware } from './EnforceSecurityPolicy.js';
export function requireRecentAuthentication(security, options = {}) { return createSecurityPolicyMiddleware(security, [{ name: 'recent-authentication', options: { maximumAgeMs: options.maximumAgeMs || options.maxAgeMs } }], options); }
export class RequireRecentAuthentication { constructor(security, options = {}) { this.middleware = requireRecentAuthentication(security, options); } handle(req, res, next) { return this.middleware(req, res, next); } }
export default RequireRecentAuthentication;
