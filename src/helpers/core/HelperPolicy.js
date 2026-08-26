'use strict';
import { boundedInteger, deepFreeze } from '../support/safe.js';
import { resolveHelperCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import { HelperExposureDeniedError, HelperPolicyViolationError, HelperRegistryFrozenError } from '../errors/HelperError.js';
const DEFAULT_RESERVED = Object.freeze(['__proto__', 'prototype', 'constructor', 'eval', 'Function', 'global', 'globalThis', 'process', 'require', 'module', 'exports', '__dirname', '__filename']);
export class HelperPolicy {
  constructor(options = {}) {
    this.profile = resolveHelperCompatibilityProfile(options.profile || 'enterprise', options.compatibility || {});
    this.maxHelpers = boundedInteger(options.maxHelpers, 10_000, 1, 1_000_000);
    this.maxAliases = boundedInteger(options.maxAliases, 50_000, 0, 2_000_000);
    this.maxMetadataBytes = boundedInteger(options.maxMetadataBytes, 64 * 1024, 256, 16 * 1024 * 1024);
    this.reserved = new Set([...(options.reservedNames || DEFAULT_RESERVED)]);
    this.allowedViewSideEffects = new Set(options.allowedViewSideEffects || ['none', 'memory']);
    this.allowedBrowserSideEffects = new Set(options.allowedBrowserSideEffects || ['none', 'memory', 'random']);
    this.exposureAllow = options.exposureAllow || null;
    this.exposureDeny = options.exposureDeny || null;
    this.frozen = false;
  }
  assertMutable() { if (this.frozen && !this.profile.allowLateRegistration) throw new HelperRegistryFrozenError(); }
  assertRegistration(definition, counts = {}) {
    this.assertMutable();
    if (counts.helpers >= this.maxHelpers) throw new HelperPolicyViolationError(`Helper count exceeds ${this.maxHelpers}.`, { code: 'HELPER_COUNT_LIMIT' });
    if ((counts.aliases || 0) + (counts.incomingAliases ?? definition.aliases.length) > this.maxAliases) throw new HelperPolicyViolationError(`Helper alias count exceeds ${this.maxAliases}.`, { code: 'HELPER_ALIAS_LIMIT', helper: definition.name });
    if (this.profile.protectReservedNames && this.reserved.has(definition.name)) throw new HelperPolicyViolationError(`Helper name '${definition.name}' is reserved.`, { code: 'HELPER_NAME_RESERVED', helper: definition.name });
    for (const alias of definition.aliases) if (this.profile.protectReservedNames && this.reserved.has(alias)) throw new HelperPolicyViolationError(`Helper alias '${alias}' is reserved.`, { code: 'HELPER_ALIAS_RESERVED', helper: definition.name });
    return true;
  }
  allowsExposure(definition, target, context = {}) {
    if (!definition.targets.includes(target)) return false;
    if (definition.sensitive && target !== 'server' && target !== 'console') return false;
    if (target === 'view') {
      if (!this.profile.viewExposure || !definition.sideEffects.every((effect) => this.allowedViewSideEffects.has(effect))) return false;
    }
    if (target === 'browser' || target === 'worker') {
      if (!this.profile.browserExposure || definition.kind === 'service' || definition.contextRequired || !definition.sideEffects.every((effect) => this.allowedBrowserSideEffects.has(effect))) return false;
    }
    if (typeof this.exposureDeny === 'function' && this.exposureDeny(definition, target, context) === true) return false;
    if (typeof this.exposureAllow === 'function' && this.exposureAllow(definition, target, context) !== true) return false;
    if (typeof definition.expose === 'function' && definition.expose(target, context) !== true) return false;
    return true;
  }
  assertExposure(definition, target, context = {}) { if (!this.allowsExposure(definition, target, context)) throw new HelperExposureDeniedError(definition.name, target, { owner: definition.owner }); return true; }
  freeze() { this.frozen = true; return this; }
  snapshot() { return deepFreeze({ profile: this.profile, maxHelpers: this.maxHelpers, maxAliases: this.maxAliases, maxMetadataBytes: this.maxMetadataBytes, reservedNames: this.reserved.size, frozen: this.frozen }); }
}
export default HelperPolicy;
