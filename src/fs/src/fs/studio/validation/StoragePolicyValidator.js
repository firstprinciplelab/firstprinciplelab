'use strict';

import StorageLintReport from './StorageLintReport.js';
import { parseDuration } from '../support/index.js';
import { StoragePolicyDeniedError } from '../errors/StorageStudioError.js';

export class StoragePolicyValidator {
  async evaluate(definition, context = {}, options = {}) {
    const source = typeof definition?.describe === 'function' ? definition.describe() : definition;
    const policy = source?.policy || {};
    const report = new StorageLintReport({ subject: `${source?.name || 'asset'} policy` });
    if (policy.requireTenant && !(context.tenantId || source?.tenant)) report.error('STORAGE_TENANT_REQUIRED', 'A tenant context is required.');
    if (source?.visibility === 'public' && context.operation === 'download' && context.authorized === false) report.error('STORAGE_DOWNLOAD_DENIED', 'Download authorization failed.');
    if (context.operation === 'remote-import' && policy.allowRemoteImport !== true) report.error('STORAGE_REMOTE_IMPORT_DENIED', 'Remote imports are disabled for this asset.');
    const retention = parseDuration(source?.retention ?? policy.retentionMs, 0);
    if (context.ageMs != null && retention > 0 && context.ageMs >= retention && context.operation !== 'retention') report.warn('STORAGE_RETENTION_DUE', 'Asset is beyond its configured retention period.', { ageMs: context.ageMs, retentionMs: retention });
    if (typeof context.authorize === 'function') {
      const result = await context.authorize(source, context);
      if (result === false || result?.allowed === false) report.error('STORAGE_AUTHORIZATION_DENIED', result?.reason || 'Application authorization denied the operation.');
    }
    if (!report.ok && options.throw !== false) throw new StoragePolicyDeniedError('Storage policy denied the operation.', { details: report.toJSON() });
    return report;
  }
}

export default StoragePolicyValidator;
