'use strict';

import { csv, parseBool } from '../support/index.js';
import { EditorMutationDeniedError } from '../errors/EditorStudioError.js';

export class EditorCommandGuard {
  constructor(options = {}) {
    this.environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    this.mutationsEnabled = parseBool(options.mutationsEnabled, false);
    this.publishEnabled = parseBool(options.publishEnabled, false);
    this.liveEnabled = parseBool(options.liveEnabled, false);
    this.requireReason = parseBool(options.requireReason, true);
    this.allowedOperations = new Set(csv(options.allowedOperations));
    this.allowedDefinitions = new Set(csv(options.allowedDefinitions));
  }
  plan(operation, options = {}) { return Object.freeze({ operation: String(operation), environment: this.environment, mutation: options.apply === true, allowed: this.check(operation, options).ok, checks: this.check(operation, options).checks }); }
  check(operation, options = {}) {
    const name = String(operation);
    const checks = [];
    checks.push({ name: 'mutationsEnabled', ok: this.mutationsEnabled || options.readOnly === true });
    checks.push({ name: 'liveEnabled', ok: options.live !== true || this.liveEnabled });
    checks.push({ name: 'operationAllowed', ok: !this.allowedOperations.size || this.allowedOperations.has(name) });
    checks.push({ name: 'definitionAllowed', ok: !options.definition || !this.allowedDefinitions.size || this.allowedDefinitions.has(String(options.definition)) });
    checks.push({ name: 'reason', ok: !this.requireReason || options.readOnly === true || !!String(options.reason || '').trim() });
    checks.push({ name: 'apply', ok: options.readOnly === true || options.apply === true });
    if (name.startsWith('publication:')) checks.push({ name: 'publishEnabled', ok: this.publishEnabled });
    return Object.freeze({ ok: checks.every((item) => item.ok), operation: name, checks: Object.freeze(checks) });
  }
  assert(operation, options = {}) { const result = this.check(operation, options); if (!result.ok) throw new EditorMutationDeniedError(`Editor Studio operation [${operation}] is not authorized.`, { details: result }); return result; }
}
export default EditorCommandGuard;
