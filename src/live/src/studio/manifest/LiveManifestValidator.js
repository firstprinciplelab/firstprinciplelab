'use strict';
import { freeze } from '../support/index.js';
export class LiveManifestValidator {
  validate(manifest, { strict = false } = {}) {
    const errors = [...(manifest?.errors || [])];
    const warnings = [...(manifest?.warnings || [])];
    if (manifest?.schemaVersion !== 1) errors.push({ code: 'manifest_schema_version_invalid' });
    if (!manifest?.buildId) errors.push({ code: 'manifest_build_id_missing' });
    if (strict && warnings.length) errors.push(...warnings.map((warning) => ({ ...warning, code: `strict_${warning.code || 'warning'}` })));
    return freeze({ ok: errors.length === 0, errors, warnings, totals: manifest?.totals || null });
  }
}
export default LiveManifestValidator;
