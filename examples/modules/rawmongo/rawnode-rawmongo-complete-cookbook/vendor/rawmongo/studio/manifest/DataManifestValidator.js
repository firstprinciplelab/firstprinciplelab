'use strict';
import { digest } from '../support/index.js';
export class DataManifestValidator {
  validate(manifest, options = {}) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') issues.push(issue('DATA_MANIFEST_MISSING', 'Manifest is missing.'));
    if (!manifest?.buildId) issues.push(issue('DATA_MANIFEST_BUILD_ID_MISSING', 'Manifest buildId is missing.'));
    if (manifest?.schemaVersion !== 1) issues.push(issue('DATA_MANIFEST_SCHEMA_UNSUPPORTED', `Unsupported schema version: ${manifest?.schemaVersion}`));
    if (manifest?.buildId) {
      const { buildId, generatedAt: _generatedAt, counts: _counts, ...stable } = manifest;
      const expected = digest(stable);
      if (expected !== buildId) issues.push(issue('DATA_MANIFEST_DIGEST_MISMATCH', 'Manifest buildId does not match its contents.', { expected, actual: buildId }));
    }
    if (options.required && !manifest) issues.push(issue('DATA_MANIFEST_REQUIRED', 'A Data Studio manifest is required.'));
    return Object.freeze({ ok: !issues.length, issues: Object.freeze(issues) });
  }
}
function issue(code, message, details = null) { return Object.freeze({ level: 'error', code, message, details }); }
export default DataManifestValidator;
