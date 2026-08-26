'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaLifecycleAnalyzer {
  analyze(modules = [], integrations = []) {
    const issues = [];
    for (const module of modules) {
      if (!module.specifier) issues.push({ level: 'error', code: 'SDSPA_MODULE_SPECIFIER_REQUIRED', module: module.id });
      if (module.required && (!module.mount || !module.unmount)) issues.push({ level: 'error', code: 'SDSPA_MODULE_LIFECYCLE_REQUIRED', module: module.id });
      if (!Number.isFinite(Number(module.timeoutMs)) || Number(module.timeoutMs) <= 0) issues.push({ level: 'error', code: 'SDSPA_MODULE_TIMEOUT_INVALID', module: module.id });
    }
    const owners = new Map();
    for (const integration of integrations) {
      const owner = String(integration.owner || integration.runtime || integration.id);
      if (owners.has(owner)) issues.push({ level: 'error', code: 'SDSPA_INTEGRATION_OWNER_CONFLICT', owner, integrations: [owners.get(owner), integration.id] });
      else owners.set(owner, integration.id);
    }
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), issues, owners: Object.fromEntries(owners) });
  }
}
export default SdspaLifecycleAnalyzer;
