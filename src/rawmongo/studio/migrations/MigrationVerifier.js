'use strict';
export class MigrationVerifier {
  async verify(options = {}) {
    const migrator = options.migrator; const issues = [];
    if (!migrator) issues.push({ level: 'error', code: 'DATA_MIGRATOR_UNAVAILABLE' });
    let status = null;
    try { status = await (migrator?.status?.() ?? migrator?.list?.()); } catch (error) { issues.push({ level: 'error', code: 'DATA_MIGRATION_STATUS_FAILED', message: error.message }); }
    return Object.freeze({ ok: !issues.length, status, issues: Object.freeze(issues) });
  }
}
export default MigrationVerifier;
