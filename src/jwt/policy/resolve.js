'use strict';

import { COMPATIBILITY_PROFILES } from '../compatibility/CompatibilityProfile.js';
import { resolveTokenPolicy } from './TokenPolicy.js';

export function tokenPolicyInput(options = {}) {
  if (options.tokenPolicy !== undefined) return options.tokenPolicy;
  if (options.tokenProfile !== undefined) return options.tokenProfile;
  if (options.purpose !== undefined) return options.purpose;
  if (options.policy && (typeof options.policy === 'string' || options.policy?.requiredClaims || options.policy?.typ || options.policy?.verify || options.policy?.sign)) return options.policy;
  if (typeof options.profile === 'string' && !Object.prototype.hasOwnProperty.call(COMPATIBILITY_PROFILES, options.profile)) return options.profile;
  return 'general';
}

export function resolveOperationTokenPolicy(options = {}) {
  return resolveTokenPolicy(tokenPolicyInput(options), options.policyRegistry);
}
