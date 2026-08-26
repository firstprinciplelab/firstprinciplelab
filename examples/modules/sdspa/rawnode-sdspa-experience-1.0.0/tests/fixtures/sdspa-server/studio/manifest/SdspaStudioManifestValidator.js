'use strict';
import { digest, deepFreeze, stableValue } from '../support/index.js';
export class SdspaStudioManifestValidator {
  validate(manifest, options = {}) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') issues.push({ level: 'error', code: 'SDSPA_STUDIO_MANIFEST_INVALID', message: 'Manifest is not an object.' });
    if (manifest?.schemaVersion !== 1) issues.push({ level: 'error', code: 'SDSPA_STUDIO_MANIFEST_SCHEMA_UNSUPPORTED', actual: manifest?.schemaVersion });
    const { generatedAt: _generatedAt, buildId, ...content } = manifest || {};
    const actual = digest(stableValue(content));
    if (buildId && buildId !== actual) issues.push({ level: 'error', code: 'SDSPA_STUDIO_MANIFEST_DIGEST_MISMATCH', expected: buildId, actual });
    if (options.required && !buildId) issues.push({ level: 'error', code: 'SDSPA_STUDIO_MANIFEST_REQUIRED', message: 'A compiled manifest is required.' });
    for (const issue of manifest?.validation?.issues || []) issues.push(issue);
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), expected: buildId || null, actual, issues });
  }
}
export default SdspaStudioManifestValidator;
