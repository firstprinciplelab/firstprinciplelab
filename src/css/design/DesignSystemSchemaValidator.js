'use strict';

const TYPES = new Set([
  'any', 'string', 'number', 'color', 'dimension', 'duration', 'font-family', 'shadow',
]);

function flatten(input, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(input || {})) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, name, out);
    else out[name] = value;
  }
  return out;
}

function regexFor(pattern) {
  const escaped = String(pattern)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('**', '§§')
    .replaceAll('*', '[^.]+')
    .replaceAll('§§', '.+');
  return new RegExp(`^${escaped}$`);
}

function inferredType(value) {
  if (typeof value === 'number') return 'number';
  const text = String(value ?? '').trim();
  if (/^#(?:[0-9a-f]{3,8})$|^(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\(/i.test(text)) return 'color';
  if (/^-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|vmin|vmax|%|ch|ex|cm|mm|in|pt|pc)$/i.test(text)) return 'dimension';
  if (/^-?\d+(?:\.\d+)?(?:ms|s)$/i.test(text)) return 'duration';
  if (/(?:^|\s)-?\d+(?:\.\d+)?px\s+-?\d/.test(text)) return 'shadow';
  return 'string';
}

function typeMatches(expected, actual) {
  if (expected === 'any') return true;
  if (expected === 'string' || expected === 'font-family') return actual === 'string';
  return expected === actual;
}

export class DesignSystemSchemaValidator {
  validate(document = {}) {
    const issues = [];
    const tokens = flatten(document.tokens || {});
    const schema = document.schema?.tokens || document.contracts?.tokens || {};

    for (const [pattern, contractValue] of Object.entries(schema)) {
      const contract = typeof contractValue === 'string' ? { type: contractValue } : contractValue || {};
      const type = String(contract.type || 'any');
      if (!TYPES.has(type)) {
        issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_TYPE_INVALID', pattern, type });
        continue;
      }

      let matcher;
      try { matcher = regexFor(pattern); }
      catch {
        issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_GLOB_INVALID', pattern });
        continue;
      }

      const matches = Object.entries(tokens).filter(([name]) => matcher.test(name));
      if (contract.required === true && !matches.length) {
        issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_REQUIRED', pattern });
      }

      for (const [name, value] of matches) {
        const actual = inferredType(value);
        if (!typeMatches(type, actual)) {
          issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_TOKEN_TYPE', name, expected: type, actual });
        }
        if (Array.isArray(contract.enum) && !contract.enum.map(String).includes(String(value))) {
          issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_TOKEN_ENUM', name });
        }
        if (contract.pattern) {
          try {
            if (!new RegExp(contract.pattern).test(String(value))) {
              issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_TOKEN_PATTERN', name });
            }
          } catch {
            issues.push({ level: 'error', code: 'CSS_DESIGN_SCHEMA_PATTERN_INVALID', pattern });
          }
        }
      }
    }

    return Object.freeze({
      ok: !issues.some((item) => item.level === 'error'),
      tokens: Object.keys(tokens).length,
      contracts: Object.keys(schema).length,
      issues: Object.freeze(issues),
    });
  }
}

export default DesignSystemSchemaValidator;
