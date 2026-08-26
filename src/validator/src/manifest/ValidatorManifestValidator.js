'use strict';

const { byteLength, sha256, stableStringify } = require('../platform/support');

class ValidatorManifestValidator {
  constructor(options = {}) { this.maxBytes = Math.max(1, Number(options.maxBytes || 16 * 1024 * 1024)); this.maxSchemas = Math.max(1, Number(options.maxSchemas || 10_000)); this.maxFields = Math.max(1, Number(options.maxFields || 100_000)); this.maxRules = Math.max(1, Number(options.maxRules || 1_000_000)); }
  validate(manifest) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') return { ok: false, issues: [{ code: 'VALIDATOR_MANIFEST_INVALID', severity: 'error', message: 'Manifest must be an object.' }] };
    const registry = manifest.kind === 'rawnode.validator.registry-manifest';
    if (!registry && manifest.kind !== 'rawnode.validator.manifest') issues.push({ code: 'VALIDATOR_MANIFEST_KIND', severity: 'error' });
    if (Number(manifest.schemaVersion) !== 1) issues.push({ code: 'VALIDATOR_MANIFEST_SCHEMA_VERSION', severity: 'error', actual: manifest.schemaVersion });
    if (Number(manifest.protocolVersion) !== 1) issues.push({ code: 'VALIDATOR_MANIFEST_PROTOCOL_VERSION', severity: 'error', actual: manifest.protocolVersion });
    const copy = { ...manifest }; delete copy.buildId; delete copy.bytes; delete copy.generatedAt;
    if (manifest.buildId !== sha256(stableStringify(copy))) issues.push({ code: 'VALIDATOR_MANIFEST_HASH', severity: 'error' });
    const bytes = byteLength(stableStringify(manifest)); if (bytes > this.maxBytes) issues.push({ code: 'VALIDATOR_MANIFEST_BYTES', severity: 'error', bytes, maximum: this.maxBytes });
    const schemas = registry ? manifest.schemas || [] : [manifest]; if (schemas.length > this.maxSchemas) issues.push({ code: 'VALIDATOR_MANIFEST_SCHEMA_LIMIT', severity: 'error' });
    let fields = 0; let rules = 0;
    const visit = (schema) => { if (!schema.id) issues.push({ code: 'VALIDATOR_MANIFEST_ID_REQUIRED', severity: 'error' }); for (const field of schema.fields || []) { fields++; if (!field.field || !Array.isArray(field.path)) issues.push({ code: 'VALIDATOR_MANIFEST_FIELD_INVALID', severity: 'error', field: field.field || null }); for (const operation of field.operations || []) { rules++; if (!operation.name || !Array.isArray(operation.targets) || !Array.isArray(operation.capabilities)) issues.push({ code: 'VALIDATOR_MANIFEST_RULE_INVALID', severity: 'error', field: field.field, rule: operation.name || null }); if (operation.deferred && operation.args?.length) issues.push({ code: 'VALIDATOR_MANIFEST_DEFERRED_ARGUMENT_DISCLOSURE', severity: 'error', field: field.field, rule: operation.name }); } if (field.nested) visit(field.nested); } };
    for (const schema of schemas) visit(schema);
    if (fields > this.maxFields) issues.push({ code: 'VALIDATOR_MANIFEST_FIELD_LIMIT', severity: 'error', fields, maximum: this.maxFields });
    if (rules > this.maxRules) issues.push({ code: 'VALIDATOR_MANIFEST_RULE_LIMIT', severity: 'error', rules, maximum: this.maxRules });
    // Field names such as `password` or `token` are valid public contract
    // identifiers and must not be mistaken for leaked secret values. Inspect
    // only metadata/options namespaces where implementation details could be
    // disclosed; deferred rule arguments are already rejected above.
    for (const schema of schemas) {
      const leaked = findDisclosure(schema.metadata, ['metadata']);
      if (leaked) issues.push({ code: 'VALIDATOR_MANIFEST_DISCLOSURE', severity: 'error', path: leaked });
      for (const field of schema.fields || []) {
        const fieldLeak = findDisclosure(field.meta, ['fields', field.field, 'meta'])
          || findDisclosure(field.options, ['fields', field.field, 'options']);
        if (fieldLeak) issues.push({ code: 'VALIDATOR_MANIFEST_DISCLOSURE', severity: 'error', field: field.field, path: fieldLeak });
      }
    }
    return { ok: !issues.some((issue) => issue.severity === 'error'), issues, bytes, schemas: schemas.length, fields, rules };
  }
}
function findDisclosure(value, path = [], seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);
  for (const [key, item] of Object.entries(value)) {
    const next = [...path, key];
    if (/^(?:callback|source|collection|table|query|secret|token|credential|private)$/i.test(key)) return next;
    const nested = findDisclosure(item, next, seen);
    if (nested) return nested;
  }
  return null;
}

module.exports = { ValidatorManifestValidator };
