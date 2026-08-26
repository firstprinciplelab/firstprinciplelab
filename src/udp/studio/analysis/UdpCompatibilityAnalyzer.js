'use strict';
export class UdpCompatibilityAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    if (context.allowLegacyJson === false) {
      for (const entry of registry.all('codec')) {
        if (entry.legacy === true) issues.push({ code:'UDP_LEGACY_CODEC_FORBIDDEN', severity:'error', definition:entry.id, message:`Legacy UDP codec [${entry.id}] is forbidden by the active profile.` });
      }
    }
    for (const entry of registry.all()) {
      if (!/^\d+\.\d+\.\d+(?:[-+].*)?$/.test(String(entry.version || ''))) issues.push({ code:'UDP_VERSION_INVALID', severity:'error', definition:entry.id, message:`UDP definition [${entry.id}] does not use a semantic version.` });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
export default UdpCompatibilityAnalyzer;
