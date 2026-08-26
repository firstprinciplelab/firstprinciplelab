'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaBuildCompatibilityAnalyzer {
  analyze(manifest = {}, runtime = {}) {
    const issues = [];
    if (runtime.buildId && manifest.buildId && runtime.buildId !== manifest.buildId) issues.push({ level: 'error', code: 'SDSPA_BUILD_MISMATCH', expected: manifest.buildId, actual: runtime.buildId, hardReload: true });
    if (runtime.importMapBuildId && manifest.importMapBuildId && runtime.importMapBuildId !== manifest.importMapBuildId) issues.push({ level: 'error', code: 'SDSPA_IMPORT_MAP_BUILD_MISMATCH', expected: manifest.importMapBuildId, actual: runtime.importMapBuildId, hardReload: true });
    if (runtime.importMapHash && manifest.importMapHash && runtime.importMapHash !== manifest.importMapHash) issues.push({ level: 'error', code: 'SDSPA_IMPORT_MAP_HASH_MISMATCH', expected: manifest.importMapHash, actual: runtime.importMapHash, hardReload: true });
    return deepFreeze({ ok: issues.length === 0, issues, hardReload: issues.some((item) => item.hardReload) });
  }
}
export default SdspaBuildCompatibilityAnalyzer;
