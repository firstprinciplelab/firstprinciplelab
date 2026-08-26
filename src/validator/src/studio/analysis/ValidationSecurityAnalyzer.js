'use strict';

const { byteLength, stableStringify } = require('../../platform/support');

const FORBIDDEN_KEY = /(?:secret|password|token|credential|private|callback|source|query|collection|table|connection|uri|dsn)/i;
const FUNCTION_MARKER = /(?:server-function|\$type"\s*:\s*"function|function\s*\()/i;

class ValidationSecurityAnalyzer {
  constructor(options = {}) {
    this.maxManifestBytes = Math.max(1, Number(options.maxManifestBytes || 16 * 1024 * 1024));
    this.maxDepth = Math.max(1, Number(options.maxDepth || 64));
    this.allowMetadataKeys = new Set(options.allowMetadataKeys || ['description', 'label', 'group', 'ui', 'placeholder', 'autocomplete']);
  }

  analyzeManifest(manifest) {
    const issues = [];
    let text = '';
    try { text = stableStringify(manifest); }
    catch (error) { return { ok: false, issues: [{ code: 'VALIDATOR_MANIFEST_UNSERIALIZABLE', severity: 'error', message: error.message }] }; }
    const bytes = byteLength(text);
    if (bytes > this.maxManifestBytes) issues.push({ code: 'VALIDATOR_MANIFEST_BYTES', severity: 'error', bytes, maximum: this.maxManifestBytes });
    if (FUNCTION_MARKER.test(text)) issues.push({ code: 'VALIDATOR_MANIFEST_FUNCTION_DISCLOSURE', severity: 'error' });
    const visit = (value, path = [], depth = 0) => {
      if (depth > this.maxDepth) { issues.push({ code: 'VALIDATOR_MANIFEST_DEPTH', severity: 'error', path: path.join('.') }); return; }
      if (!value || typeof value !== 'object') return;
      for (const [key, item] of Object.entries(value)) {
        const next = [...path, key];
        if (FORBIDDEN_KEY.test(key) && !this.allowMetadataKeys.has(key)) {
          const permittedEnvelope = key === 'sourceBuildId';
          if (!permittedEnvelope) issues.push({ code: 'VALIDATOR_MANIFEST_SENSITIVE_KEY', severity: 'error', path: next.join('.') });
        }
        if (typeof item === 'function') issues.push({ code: 'VALIDATOR_MANIFEST_FUNCTION', severity: 'error', path: next.join('.') });
        visit(item, next, depth + 1);
      }
    };
    visit(manifest);
    for (const schema of manifest?.schemas || [manifest]) {
      for (const field of schema?.fields || []) {
        for (const operation of field.operations || []) {
          if (operation.deferred && operation.args?.length) issues.push({ code: 'VALIDATOR_SERVER_RULE_ARGUMENT_DISCLOSURE', severity: 'error', field: field.field, rule: operation.name });
          if (operation.authoritative && !operation.deferred && !operation.targets?.includes('browser')) issues.push({ code: 'VALIDATOR_AUTHORITY_CLASSIFICATION_INVALID', severity: 'error', field: field.field, rule: operation.name });
        }
      }
    }
    return Object.freeze({ ok: !issues.some((issue) => issue.severity === 'error'), bytes, issues: Object.freeze(issues) });
  }

  analyzeCompiled(compiled) {
    const issues = [];
    for (const field of compiled?.fields || []) {
      if (field.meta?.sensitive === true && !field.meta?.redact) issues.push({ code: 'VALIDATOR_SENSITIVE_FIELD_REDACTION_UNDECLARED', severity: 'warning', field: field.field });
      for (const operation of field.operations || []) {
        if (operation.definition?.sensitive && operation.definition?.meta?.privacy === 'public') issues.push({ code: 'VALIDATOR_SENSITIVE_RULE_PUBLIC', severity: 'error', field: field.field, rule: operation.name });
        if (operation.name === 'regex' && operation.args?.[0] instanceof RegExp && operation.args[0].source.length > 4096) issues.push({ code: 'VALIDATOR_REGEX_TOO_LARGE', severity: 'warning', field: field.field, rule: operation.name });
      }
    }
    return Object.freeze({ ok: !issues.some((issue) => issue.severity === 'error'), issues: Object.freeze(issues) });
  }
}

module.exports = { ValidationSecurityAnalyzer };
