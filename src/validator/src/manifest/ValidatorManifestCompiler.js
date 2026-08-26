'use strict';

const { classifyRule } = require('./RuleCapabilityCatalog');
const { byteLength, cloneSafe, sha256, stableStringify } = require('../platform/support');

class ValidatorManifestCompiler {
  constructor(options = {}) {
    if (!options.manager) throw new TypeError('ValidatorManifestCompiler requires a ValidatorManager.');
    this.manager = options.manager;
    this.maxSchemas = Math.max(1, Number(options.maxSchemas || 10_000));
    this.maxFields = Math.max(1, Number(options.maxFields || 100_000));
    this.maxRules = Math.max(1, Number(options.maxRules || 1_000_000));
    this.maxBytes = Math.max(1, Number(options.maxBytes || 16 * 1024 * 1024));
    this.studioVersion = options.studioVersion || '3.0.0';
  }

  compileSchema(id, schema, options = {}) {
    const compiled = this.manager.compile(schema, options.compile || {});
    const counters = { fields: 0, rules: 0 };
    const manifest = this._schema(compiled, { ...options, id: id || compiled.id }, counters);
    if (counters.fields > this.maxFields) throw new RangeError(`Validator manifest fields exceed ${this.maxFields}.`);
    if (counters.rules > this.maxRules) throw new RangeError(`Validator manifest rules exceed ${this.maxRules}.`);
    const stable = { kind: 'rawnode.validator.manifest', schemaVersion: 1, protocolVersion: 1, studioVersion: this.studioVersion, target: options.target || 'browser', id: manifest.id, version: manifest.version, description: manifest.description, sourceBuildId: manifest.sourceBuildId, generatedAt: options.generatedAt || new Date().toISOString(), options: manifest.options, dependencies: manifest.dependencies, fields: manifest.fields, metadata: publicMetadata(options.metadata || {}) };
    const integrity = { ...stable }; delete integrity.generatedAt;
    const buildId = sha256(stableStringify(integrity));
    const output = { ...stable, buildId };
    const bytes = byteLength(stableStringify(output));
    if (bytes > this.maxBytes) throw new RangeError(`Validator manifest exceeds ${this.maxBytes} bytes.`);
    return Object.freeze({ ...output, bytes });
  }

  compileRegistry(entries = [], options = {}) {
    const list = Array.from(entries || []);
    if (list.length > this.maxSchemas) throw new RangeError(`Validator manifest registry exceeds ${this.maxSchemas} schemas.`);
    const schemas = list.map((entry) => this.compileSchema(entry.id, entry.schema, { ...options, ...(entry.options || {}), metadata: { ...(entry.metadata || {}), ...(entry.options?.metadata || {}) } }));
    const stable = { kind: 'rawnode.validator.registry-manifest', schemaVersion: 1, protocolVersion: 1, studioVersion: this.studioVersion, target: options.target || 'browser', generatedAt: options.generatedAt || new Date().toISOString(), schemas: schemas.map((schema) => ({ ...schema, bytes: undefined })) };
    const integrity = { ...stable }; delete integrity.generatedAt;
    const buildId = sha256(stableStringify(integrity));
    const output = { ...stable, buildId };
    const bytes = byteLength(stableStringify(output));
    if (bytes > this.maxBytes) throw new RangeError(`Validator registry manifest exceeds ${this.maxBytes} bytes.`);
    return Object.freeze({ ...output, bytes });
  }

  _schema(compiled, options, counters) {
    const fields = compiled.fields.map((field) => {
      counters.fields++;
      const operations = field.operations.map((operation) => {
        counters.rules++;
        const capability = classifyRule(operation);
        const portable = capability.targets.includes(options.target || 'browser');
        const disclose = portable && capability.privacy === 'public' && !capability.capabilities.includes('database') && !capability.capabilities.includes('network');
        return Object.freeze({
          name: operation.name,
          code: operation.definition?.code || operation.name.toUpperCase(),
          phase: operation.phase,
          kind: operation.kind,
          async: operation.async === true,
          workerSafe: operation.workerSafe === true,
          targets: Object.freeze([...capability.targets]),
          capabilities: Object.freeze([...capability.capabilities]),
          authoritative: capability.authoritative,
          deferred: !portable,
          version: String(operation.definition?.version || '1'),
          args: Object.freeze(disclose ? operation.args.map(serializeArgument) : []),
        });
      });
      return Object.freeze({
        field: field.field,
        path: Object.freeze([...field.path]),
        wildcard: field.wildcard === true,
        type: typeof field.type === 'string' ? field.type : 'custom',
        optional: field.optional === true,
        nullable: field.nullable === true,
        options: Object.freeze(publicOptions(field.options || {})),
        messages: Object.freeze(cloneSafe(field.messages || {})),
        meta: Object.freeze(publicMetadata(field.meta || {})),
        dependencies: Object.freeze(dependenciesFor(field)),
        operations: Object.freeze(operations),
        nested: field.nested ? this._schema(field.nested, options, counters) : null,
        nestedScalar: field.nestedScalar === true,
      });
    });
    return Object.freeze({ id: options.id || compiled.id, version: String(compiled.version || '1'), description: compiled.description || null, sourceBuildId: sha256(stableStringify({ id: compiled.id, version: compiled.version, sourceHash: compiled.sourceHash, registryGeneration: compiled.registryGeneration })), options: Object.freeze(publicOptions(compiled.options || {})), dependencies: Object.freeze(Object.fromEntries(fields.map((field) => [field.field, field.dependencies]))), fields: Object.freeze(fields) });
  }
}

function dependenciesFor(field) { const output = new Set(); for (const operation of field.operations || []) { const name = operation.name; const args = operation.args || []; if (['same','different','requiredIf','requiredUnless','prohibitedIf','prohibitedUnless'].includes(name) && typeof args[0] === 'string') output.add(args[0]); if (['requiredWith','requiredWithAll','requiredWithout','requiredWithoutAll','prohibitedWith','prohibitedWithout'].includes(name)) for (const value of args) if (typeof value === 'string') output.add(value); } return [...output]; }
function publicOptions(input) { const output = {}; for (const [key, value] of Object.entries(input || {})) { if (['refinements','transforms','when'].includes(key) || typeof value === 'function') continue; output[key] = cloneSafe(value); } return output; }
function publicMetadata(input) { const output = {}; for (const [key, value] of Object.entries(input || {})) { if (/(?:secret|password|token|credential|collection|table|query|callback|source|private)/i.test(key) || typeof value === 'function') continue; output[key] = cloneSafe(value); } return output; }
function serializeArgument(value) { if (value instanceof RegExp) return { $type: 'regexp', source: value.source, flags: value.flags }; if (value instanceof Date) return { $type: 'date', value: value.toISOString() }; if (typeof value === 'bigint') return { $type: 'bigint', value: String(value) }; if (typeof value === 'function') return { $type: 'server-function', name: value.name || 'anonymous' }; if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { $type: 'bytes', value: Buffer.from(value).toString('base64') }; if (Array.isArray(value)) return value.map(serializeArgument); if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serializeArgument(item)])); return value; }
module.exports = { ValidatorManifestCompiler, serializeArgument, publicOptions, publicMetadata };
