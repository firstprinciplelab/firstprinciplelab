'use strict';

import { AuthorizationResponse } from '../../gate.js';
import { deepFreeze, randomId } from '../support.js';

export class AccessGateAdapter {
  constructor(options = {}) {
    this.gate = options.gate || null;
    this.access = options.access || null;
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.preferAccess = options.preferAccess !== false;
  }

  async inspect(ability, user, ...args) {
    const context = extractContext(args);
    const subject = args.length ? args[0] : null;
    const decisionId = randomId('access-decision');

    if (this.preferAccess && this.access?.inspect) {
      try {
        const result = await this.access.inspect(user, ability, subject, { ...context, decisionId });
        return normalize(result, decisionId, 'access');
      } catch (error) {
        this.logger?.warn?.('[auth:access] AccessManager inspection failed; falling back to Gate', { ability, code: error?.code, message: error?.message });
      }
    }

    if (this.gate?.inspect) {
      const result = await this.gate.inspect(ability, user, ...args);
      return normalize(result, decisionId, 'gate');
    }

    return new AuthorizationResponse(false, 'This action is unauthorized.', 403, 'AUTH_ABILITY_UNDEFINED', { decisionId, source: 'none' });
  }

  async allows(ability, user, ...args) { return (await this.inspect(ability, user, ...args)).allowed; }
  async denies(ability, user, ...args) { return !(await this.allows(ability, user, ...args)); }
  async authorize(ability, user, ...args) {
    const result = await this.inspect(ability, user, ...args);
    if (result.allowed) return result;
    if (this.gate?.authorize && result.meta?.source === 'gate') return this.gate.authorize(ability, user, ...args);
    const error = Object.assign(new Error(result.message || 'This action is unauthorized.'), {
      name: 'AuthorizationException', code: result.code || 'AUTH_FORBIDDEN', status: result.status || 403, ability, details: result.meta,
    });
    throw error;
  }

  snapshot() { return deepFreeze({ gate: !!this.gate, access: !!this.access, preferAccess: this.preferAccess }); }
}

function normalize(result, decisionId, source) {
  if (result instanceof AuthorizationResponse) {
    return new AuthorizationResponse(result.allowed, result.message, result.status, result.code, { ...(result.meta || {}), decisionId, source });
  }
  const allowed = result?.allowed ?? result?.ok ?? result === true;
  return new AuthorizationResponse(!!allowed, result?.message || (allowed ? 'Allowed.' : 'This action is unauthorized.'), result?.status || (allowed ? 200 : 403), result?.code || (allowed ? 'AUTH_ALLOWED' : 'AUTH_FORBIDDEN'), {
    decisionId: result?.id || decisionId,
    source,
    reasons: result?.reasons || result?.reason || null,
    obligations: result?.obligations || [],
    policy: result?.policy || null,
    cacheable: result?.cacheable ?? null,
  });
}
function extractContext(args) {
  const last = args[args.length - 1];
  return last && typeof last === 'object' && last.__authDecisionContext === true ? last : {};
}

export default AccessGateAdapter;
