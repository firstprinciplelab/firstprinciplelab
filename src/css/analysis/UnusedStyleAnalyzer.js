'use strict';

const SIMPLE_CLASS = /^\.[A-Za-z_][\w-]*$/;
const SIMPLE_ID = /^#[A-Za-z_][\w-]*$/;
const SIMPLE_TAG = /^[A-Za-z][\w-]*$/;

export class UnusedStyleAnalyzer {
  analyze(ruleIndex, usage = {}) {
    const classes = new Set((usage.classes || []).map(String));
    const ids = new Set((usage.ids || []).map(String));
    const tags = new Set((usage.tags || []).map((value) => String(value).toLowerCase()));
    const selectors = new Set((usage.selectors || []).map(String));
    const dynamicPatterns = (usage.dynamicPatterns || []).map((entry) => entry instanceof RegExp ? entry : new RegExp(String(entry)));
    const unused = []; const used = []; const unknown = [];
    for (const rule of ruleIndex?.rules || []) {
      let state = 'unused'; let evidence = null;
      for (const selector of rule.selectors || []) {
        if (selectors.has(selector)) { state = 'used'; evidence = `selector:${selector}`; break; }
        if (SIMPLE_CLASS.test(selector) && classes.has(selector.slice(1))) { state = 'used'; evidence = `class:${selector.slice(1)}`; break; }
        if (SIMPLE_ID.test(selector) && ids.has(selector.slice(1))) { state = 'used'; evidence = `id:${selector.slice(1)}`; break; }
        if (SIMPLE_TAG.test(selector) && tags.has(selector.toLowerCase())) { state = 'used'; evidence = `tag:${selector}`; break; }
        if (dynamicPatterns.some((pattern) => pattern.test(selector))) { state = 'unknown'; evidence = 'dynamic-pattern'; break; }
        if (!SIMPLE_CLASS.test(selector) && !SIMPLE_ID.test(selector) && !SIMPLE_TAG.test(selector)) state = 'unknown';
      }
      const result = Object.freeze({ ruleId: rule.id, selectorText: rule.selectorText, state, evidence });
      if (state === 'used') used.push(result); else if (state === 'unused') unused.push(result); else unknown.push(result);
    }
    return Object.freeze({ used: Object.freeze(used), unused: Object.freeze(unused), unknown: Object.freeze(unknown), summary: Object.freeze({ rules: used.length + unused.length + unknown.length, used: used.length, unused: unused.length, unknown: unknown.length }) });
  }
}

export default UnusedStyleAnalyzer;
