'use strict';

export class CacheKeyPolicy {
  assess(definition) {
    const value = definition?.definition || definition || {};
    const issues = [];
    if (
      value.scope === 'tenant'
      && !/tenant/i.test(
        `${value.namespace} ${value.keyTemplate} ${(value.tags || []).join(' ')}`,
      )
    ) {
      issues.push('tenant-scope-missing');
    }
    if (String(value.keyTemplate || '').length > 1024) {
      issues.push('template-too-long');
    }
    if ((value.tags || []).length > 128) {
      issues.push('too-many-tags');
    }
    return Object.freeze({
      ok: !issues.length,
      issues: Object.freeze(issues),
    });
  }
}

export default CacheKeyPolicy;
