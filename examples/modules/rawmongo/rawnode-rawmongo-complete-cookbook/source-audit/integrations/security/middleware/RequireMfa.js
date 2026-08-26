'use strict';

import { createSecurityPolicyMiddleware } from './EnforceSecurityPolicy.js';
export function requireMfa(security, options = {}) { return createSecurityPolicyMiddleware(security, ['authenticated', 'mfa'], options); }
export class RequireMfa { constructor(security, options = {}) { this.middleware = requireMfa(security, options); } handle(req, res, next) { return this.middleware(req, res, next); } }
export default RequireMfa;
