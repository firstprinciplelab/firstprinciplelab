'use strict';

import { deepFreeze } from './support.js';

export class AdaptiveStylePlanner {
  constructor(options = {}) {
    this.maxRules = Math.max(1, Number(options.maxRules || 10_000));
  }

  plan(context = {}, rules = []) {
    if (!Array.isArray(rules) || rules.length > this.maxRules) throw Object.assign(new RangeError('Adaptive style rule limit exceeded.'), { code: 'CSS_ADAPTIVE_RULE_LIMIT' });
    const matches = [];
    const merged = { tokens: {}, attributes: {}, classes: [], recipes: {} };
    for (const rule of rules) {
      const result = evaluate(rule.when || {}, context);
      if (!result.match) continue;
      matches.push({ id: rule.id || null, score: result.score, when: rule.when || {} });
      const output = rule.output && typeof rule.output === 'object' ? rule.output : rule;
      Object.assign(merged.tokens, output.tokens || {});
      Object.assign(merged.attributes, output.attributes || {});
      merged.classes.push(...(Array.isArray(output.classes) ? output.classes : output.classes ? [output.classes] : []));
      Object.assign(merged.recipes, output.recipes || {});
    }
    matches.sort((a, b) => a.score - b.score);
    return deepFreeze({ context: { ...context }, matches, output: { ...merged, classes: [...new Set(merged.classes.map(String))] } });
  }
}

function evaluate(conditions, context) {
  let score = 0;
  for (const [key, expected] of Object.entries(conditions || {})) {
    const actual = key.split('.').reduce((value, part) => value?.[part], context);
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if (expected.min != null && !(Number(actual) >= Number(expected.min))) return { match: false, score };
      if (expected.max != null && !(Number(actual) <= Number(expected.max))) return { match: false, score };
      if (expected.in && !expected.in.includes(actual)) return { match: false, score };
      if (expected.notIn && expected.notIn.includes(actual)) return { match: false, score };
      if (expected.matches && !(new RegExp(expected.matches).test(String(actual ?? '')))) return { match: false, score };
    } else if (Array.isArray(expected) ? !expected.includes(actual) : actual !== expected) return { match: false, score };
    score++;
  }
  return { match: true, score };
}
export default AdaptiveStylePlanner;
