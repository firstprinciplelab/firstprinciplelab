'use strict';

import { CacheLintReport } from './CacheLintReport.js';

const PLACEHOLDER = /\{([A-Za-z0-9_.-]+)\}/g;

export class CacheDefinitionValidator {
  validate(record, options = {}) {
    const definition = record?.definition
      || (typeof record?.describe === 'function' ? record.describe() : record);
    const report = new CacheLintReport(
      definition?.key || definition?.id || 'cache',
    );

    if (!definition?.id) {
      return report
        .add('error', 'CACHE_ID_REQUIRED', 'Cache definition requires a stable id.')
        .toJSON();
    }

    if (definition.kind !== 'cache') return report.toJSON();

    const variables = definition.variables?.schema
      || definition.variables?.definitions
      || definition.variables?.toJSON?.()?.schema
      || definition.variables
      || {};

    for (const template of [
      definition.namespace,
      definition.keyTemplate,
      ...(definition.tags || []),
    ]) {
      for (const match of String(template || '').matchAll(PLACEHOLDER)) {
        const root = match[1].split('.')[0];
        if (!Object.prototype.hasOwnProperty.call(variables, root)) {
          report.add(
            'error',
            'CACHE_VARIABLE_UNDECLARED',
            `Template variable [${match[1]}] is not declared.`,
            { template },
          );
        }
      }
    }

    if (
      definition.scope === 'tenant'
      && !variables.tenantId
      && !variables.tenant_id
    ) {
      report.add(
        'error',
        'CACHE_TENANT_VARIABLE_REQUIRED',
        'Tenant-scoped cache requires tenantId or tenant_id.',
      );
    }

    if (
      definition.scope === 'user'
      && !variables.userId
      && !variables.user_id
    ) {
      report.add(
        'error',
        'CACHE_USER_VARIABLE_REQUIRED',
        'User-scoped cache requires userId or user_id.',
      );
    }

    if (['write-through', 'l2-required', 'atomic-per-key'].includes(definition.consistency) && definition.l2 === false) {
      report.add(
        'error',
        'CACHE_REDIS_POLICY_CONFLICT',
        'Redis-required cache cannot disable L2.',
      );
    }

    if (definition.requiresEncryption && !definition.sensitive?.length) {
      report.add(
        'warning',
        'CACHE_ENCRYPTION_WITHOUT_CLASSIFICATION',
        'Encryption is required but no sensitive fields are classified.',
      );
    }

    if (
      !definition.invalidateOn?.length
      && !['request', 'process'].includes(definition.scope)
    ) {
      report.add(
        options.strict ? 'error' : 'warning',
        'CACHE_INVALIDATION_MISSING',
        'Persistent/shared cache has no invalidation events.',
      );
    }

    if (
      definition.cardinality?.bounded === false || (!definition.cardinality?.maximum && !definition.cardinality?.max && definition.cardinality?.bounded !== true)
      && ['tenant', 'user', 'resource', 'distributed'].includes(definition.scope)
    ) {
      report.add(
        'warning',
        'CACHE_CARDINALITY_UNBOUNDED',
        'Shared cache has no maxCardinality policy.',
      );
    }

    if (definition.maxValueBytes > 64 * 1024 * 1024) {
      report.add(
        'warning',
        'CACHE_VALUE_LIMIT_HIGH',
        'Cache value limit exceeds 64 MiB.',
      );
    }

    return report.toJSON();
  }
}

export default CacheDefinitionValidator;
