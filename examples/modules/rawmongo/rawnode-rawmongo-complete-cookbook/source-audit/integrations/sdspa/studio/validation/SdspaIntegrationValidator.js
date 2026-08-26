'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaIntegrationValidator {
  validate(integration = {}, options = {}) {
    const issues = [];
    if (!integration.id) issues.push({ level: 'error', code: 'SDSPA_INTEGRATION_ID_REQUIRED', message: 'Integration id is required.' });
    if (!integration.runtime) issues.push({ level: 'error', code: 'SDSPA_INTEGRATION_RUNTIME_REQUIRED', message: 'Integration runtime is required.', integration: integration.id || null });
    if (integration.module && !allowed(String(integration.module), options.allowedPrefixes || ['#','/assets/js/'])) issues.push({ level: 'error', code: 'SDSPA_INTEGRATION_MODULE_PREFIX_DENIED', message: 'Integration module prefix is not allowed.', integration: integration.id, module: integration.module });
    if (integration.metadata?.navigationAuthority === true) issues.push({ level: 'error', code: 'SDSPA_INTEGRATION_NAVIGATION_AUTHORITY_CONFLICT', message: 'SDSPA integrations may not claim broad navigation authority.', integration: integration.id });
    return deepFreeze({ ok: !issues.some((entry) => entry.level === 'error'), issues });
  }
}
function allowed(value, prefixes) { return prefixes.some((prefix) => value.startsWith(prefix)); }
export default SdspaIntegrationValidator;
