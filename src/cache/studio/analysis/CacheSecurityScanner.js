'use strict';

export class CacheSecurityScanner {
  analyze(records = [], topology = {}) {
    const findings = [];
    const stores = topology.stores || {};

    for (const record of records) {
      const definition = record.definition || record;
      if (definition.kind !== 'cache') continue;

      const storeKnown = Object.prototype.hasOwnProperty.call(
        stores,
        definition.store,
      );
      const store = stores[definition.store] || {};
      const encrypted = store.encryption?.enabled === true
        || store.encryptionEnabled === true;

      if (definition.requiresEncryption && !storeKnown) {
        findings.push(Object.freeze({
          severity: 'warning',
          code: 'CACHE_ENCRYPTION_UNVERIFIED',
          definition: definition.id,
          store: definition.store,
        }));
      } else if (definition.requiresEncryption && !encrypted) {
        findings.push(Object.freeze({
          severity: 'error',
          code: 'CACHE_ENCRYPTION_REQUIRED',
          definition: definition.id,
          store: definition.store,
        }));
      }

      if (
        (definition.sensitive || []).length
        && definition.failurePolicy === 'open'
        && definition.scope === 'distributed'
      ) {
        findings.push(Object.freeze({
          severity: 'warning',
          code: 'CACHE_SENSITIVE_FAIL_OPEN',
          definition: definition.id,
        }));
      }

      const variables = definition.variables?.schema
        || definition.variables
        || {};
      if (
        Object.keys(variables).some(
          (name) => /token|secret|password|credential/i.test(name)
            && variables[name]?.sensitive !== true,
        )
      ) {
        findings.push(Object.freeze({
          severity: 'warning',
          code: 'CACHE_SENSITIVE_VARIABLE_UNCLASSIFIED',
          definition: definition.id,
        }));
      }
    }

    return Object.freeze({
      ok: !findings.some((finding) => finding.severity === 'error'),
      findings: Object.freeze(findings),
    });
  }
}

export default CacheSecurityScanner;
