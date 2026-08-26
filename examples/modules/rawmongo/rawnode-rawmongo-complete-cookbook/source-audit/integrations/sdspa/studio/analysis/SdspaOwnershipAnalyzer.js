'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaOwnershipAnalyzer {
  analyze(input = {}) {
    const issues = [];
    const navigationOwners = (input.integrations || []).filter((item) => item.metadata?.navigationAuthority === true || item.owner === 'navigation');
    if (navigationOwners.length > 0) issues.push({ level: 'error', code: 'SDSPA_NAVIGATION_AUTHORITY_CONFLICT', integrations: navigationOwners.map((item) => item.id), message: 'SDSPA must remain the sole broad navigation authority.' });
    const domains = new Map();
    for (const integration of input.integrations || []) {
      for (const domain of integration.metadata?.stateDomains || []) {
        const current = domains.get(domain);
        if (current && current !== integration.owner) issues.push({ level: 'error', code: 'SDSPA_STATE_OWNER_CONFLICT', domain, owners: [current, integration.owner] });
        else domains.set(domain, integration.owner);
      }
    }
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), issues, stateDomains: Object.fromEntries(domains) });
  }
}
export default SdspaOwnershipAnalyzer;
