'use strict';

export class DeterministicHighlighterFuzzer {
  constructor(options = {}) { this.seed = Number(options.seed) || 0x5241574e; this.alphabet = options.alphabet || `<>/='"{}[]()@:$;,.+-_*&|!?\\\n\t abcXYZ019é中`; }
  random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 0x100000000; }
  string(maxLength = 256) { const length = Math.floor(this.random() * Math.max(1, maxLength)); let output = ''; for (let index = 0; index < length; index++) output += this.alphabet[Math.floor(this.random() * this.alphabet.length)]; return output; }
  cases(count = 1_000, maxLength = 256) { return Array.from({ length: count }, () => this.string(maxLength)); }
  run(runtime, languages, options = {}) {
    const issues = []; const list = Array.isArray(languages) ? languages : [languages]; const cases = this.cases(options.count || 1_000, options.maxLength || 256);
    for (const language of list) for (const source of cases) {
      try { const result = runtime.tokenizeDetailed(source, language, { throwOnError: true, cache: false }); const reconstructed = result.tokens.map((token) => token.value).join(''); if (reconstructed !== source) issues.push({ language, source, code: 'SOURCE_CONSERVATION' }); }
      catch (error) { issues.push({ language, source, code: error.code || 'TOKENIZER_ERROR', message: error.message }); }
      if (issues.length >= (options.maxIssues || 100)) break;
    }
    return Object.freeze({ ok: issues.length === 0, seed: this.seed, cases: cases.length, languages: list, issues: Object.freeze(issues) });
  }
}
export default DeterministicHighlighterFuzzer;
