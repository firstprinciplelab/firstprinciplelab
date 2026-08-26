'use strict';

const { atomicWrite, cloneSafe, sha256, stableStringify } = require('../platform/support');
const defaultCorpus = require('./default-corpus');

class BehavioralContractManifest {
  constructor(options = {}) { if (!options.api) throw new TypeError('BehavioralContractManifest requires the validator API.'); this.api = options.api; this.corpus = options.corpus || defaultCorpus; this.version = Number(options.version || 1); }
  async capture(options = {}) {
    const profiles = options.profiles || ['legacy', 'strict', 'enterprise'];
    const cases = [];
    for (const fixture of options.corpus || this.corpus) {
      for (const profile of fixture.profiles || profiles) {
        if (!profiles.includes(profile)) continue;
        cases.push(await this.captureCase(fixture, profile, options));
      }
    }
    const stable = { kind: 'rawnode.validator.behavior-manifest', version: this.version, apiVersion: options.apiVersion || null, node: process.version, cases };
    return Object.freeze({ ...stable, fingerprint: sha256(stableStringify({ ...stable, node: undefined })) });
  }
  async captureCase(fixture, profile, options = {}) {
    const input = cloneSafe(fixture.input); const before = cloneSafe(input); const validator = new this.api.SchemaValidator(fixture.schema, { profile, observability: { enabled: false }, ...(fixture.options || {}) });
    try {
      const raw = fixture.async ? await validator.validateAsync(input, fixture.context || {}) : validator.validate(input, fixture.context || {});
      return Object.freeze({ id: fixture.id, profile, schemaFingerprint: sha256(stableStringify(fixture.schema)), inputBefore: before, inputAfter: cloneSafe(input), result: normalizeResult(raw), error: null });
    } catch (error) {
      return Object.freeze({ id: fixture.id, profile, schemaFingerprint: sha256(stableStringify(fixture.schema)), inputBefore: before, inputAfter: cloneSafe(input), result: null, error: normalizeError(error) });
    } finally { await validator.close?.(); }
  }
  compare(current, expected) {
    const expectedMap = new Map((expected?.cases || []).map((entry) => [`${entry.id}:${entry.profile}`, entry]));
    const currentMap = new Map((current?.cases || []).map((entry) => [`${entry.id}:${entry.profile}`, entry]));
    const missing = []; const added = []; const changed = [];
    for (const [key, value] of expectedMap) { if (!currentMap.has(key)) missing.push(key); else if (stableStringify(value) !== stableStringify(currentMap.get(key))) changed.push({ key, expected: value, current: currentMap.get(key) }); }
    for (const key of currentMap.keys()) if (!expectedMap.has(key)) added.push(key);
    return { ok: missing.length === 0 && changed.length === 0, missing, added, changed, expectedFingerprint: expected?.fingerprint || null, currentFingerprint: current?.fingerprint || null };
  }
  async write(file, manifest) { await atomicWrite(file, `${stableStringify(manifest, 2)}\n`, 0o600); return { ok: true, file, fingerprint: manifest.fingerprint, cases: manifest.cases.length }; }
}

function normalizeResult(result) {
  if (!result) return result;
  if (typeof result.toJSON === 'function') result = result.toJSON();
  const errors = normalizeErrors(result.errors || result.errorBag?.toObject?.() || {});
  const issues = (result.issues || result.errorBag?.all?.() || []).map((issue) => { const value = typeof issue.toJSON === 'function' ? issue.toJSON() : issue; return { field: value.field || (value.path || []).join('.'), path: value.path || [], rule: value.rule || null, code: value.code || null, severity: value.severity || 'error', status: value.status || null, message: value.message || null }; });
  return { isValid: result.isValid ?? result.valid ?? !Object.keys(errors).length, errors, issues, validatedData: cloneSafe(result.validatedData || result.data || undefined), sanitizedData: cloneSafe(result.sanitizedData), profile: result.profile || null };
}
function normalizeErrors(errors) { const output = {}; for (const [field, values] of Object.entries(errors || {})) output[field] = (Array.isArray(values) ? values : [values]).map((value) => typeof value === 'string' ? { message: value, code: null, severity: 'error', status: null } : { message: value?.message || String(value), code: value?.code || null, severity: value?.severity || 'error', status: value?.status || null }); return output; }
function normalizeError(error) { return { name: error.name || 'Error', code: error.code || null, status: error.status || null, message: error.message || String(error) }; }
module.exports = { BehavioralContractManifest, normalizeResult, normalizeErrors };
