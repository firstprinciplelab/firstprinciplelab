'use strict';

const { normalizeResult } = require('./BehavioralContractManifest');
const { cloneSafe, stableStringify } = require('../platform/support');
const defaultCorpus = require('./default-corpus');

class DifferentialValidationRunner {
  constructor(options = {}) { if (!options.manager) throw new TypeError('DifferentialValidationRunner requires the current ValidatorManager.'); if (!options.universal) throw new TypeError('DifferentialValidationRunner requires a UniversalRuntimeLoader.'); this.manager = options.manager; this.universal = options.universal; this.corpus = options.corpus || defaultCorpus; }
  async run(options = {}) {
    const cases = []; const corpus = options.corpus || this.corpus;
    const universalManager = await this.universal.manager({ profile: options.universalProfile || 'universal', target: options.target || 'node', fresh: options.fresh === true });
    for (const fixture of corpus) {
      if (fixture.profiles && !fixture.profiles.includes('strict')) continue;
      const currentInput = cloneSafe(fixture.input); const candidateInput = cloneSafe(fixture.input);
      let current; let candidate; let currentError = null; let candidateError = null;
      try { current = normalizeResult(await this.manager.validateAsync(fixture.schema, currentInput, fixture.context || {}, { profile: 'strict', unknownKeys: 'strip' })); } catch (error) { currentError = normalizeException(error); }
      try { candidate = normalizeResult(await universalManager.validateAsync(fixture.schema, candidateInput, fixture.context || {}, { unknownKeys: 'strip', mode: 'local' })); } catch (error) { candidateError = normalizeException(error); }
      const comparison = compareNormalized(current, candidate, currentError, candidateError, options);
      cases.push({ id: fixture.id, ok: comparison.ok, comparison, current, candidate, currentError, candidateError });
    }
    const changed = cases.filter((entry) => !entry.ok);
    return { ok: changed.length === 0, total: cases.length, matched: cases.length - changed.length, changed: changed.length, cases };
  }
}
function compareNormalized(current, candidate, currentError, candidateError, options = {}) {
  if (currentError || candidateError) return { ok: stableStringify(currentError) === stableStringify(candidateError), reason: 'exception', currentError, candidateError };
  const left = compact(current, options); const right = compact(candidate, options); return { ok: stableStringify(left) === stableStringify(right), current: left, candidate: right };
}
function compact(result, options = {}) {
  const grouped = Object.create(null);
  if (result?.issues?.length) {
    for (const issue of result.issues) {
      const field = issue.field || (issue.path || []).join('.');
      const list = grouped[field] || (grouped[field] = []);
      list.push(options.messages === true ? issue : { code: issue.code, severity: issue.severity });
    }
  } else {
    for (const [field, values] of Object.entries(result?.errors || {})) {
      grouped[field] = values.map((entry) => options.messages === true ? entry : { code: entry.code, severity: entry.severity });
    }
  }
  return { isValid: result?.isValid, errors: grouped, validatedData: result?.isValid ? result?.validatedData : undefined };
}
function normalizeException(error) { return { name: error.name || 'Error', code: error.code || null, status: error.status || null }; }
module.exports = { DifferentialValidationRunner, compareNormalized };
