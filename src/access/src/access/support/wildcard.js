'use strict';

import { normalizePermissionName } from './normalize.js';

const REGEX_SPECIAL = /[.+^${}()|[\]\\]/g;

function escapeRegex(value) {
  return String(value).replace(REGEX_SPECIAL, '\\$&');
}

export function expandBraces(pattern) {
  const input = String(pattern || '');
  const match = /\{([^{}]+)\}/.exec(input);
  if (!match) return [input];
  const before = input.slice(0, match.index);
  const after = input.slice(match.index + match[0].length);
  const choices = match[1].split(',').map((entry) => entry.trim()).filter(Boolean);
  const out = [];
  for (const choice of choices) {
    for (const rest of expandBraces(after)) out.push(before + choice + rest);
  }
  return out;
}

export function isWildcardPattern(value) {
  const s = String(value || '');
  return s.includes('*') || s.includes('{') || s.includes('}');
}

export function compileWildcard(pattern, options = {}) {
  const delimiter = options.delimiter || '.';
  const raw = normalizePermissionName(pattern);
  const expanded = expandBraces(raw);
  const regexes = expanded.map((entry) => {
    let source = '';
    for (let i = 0; i < entry.length; i++) {
      const char = entry[i];
      if (char === '*') {
        if (entry[i + 1] === '*') {
          source += '.*';
          i++;
        } else {
          source += delimiter === '.' ? '[^.]*' : `[^${escapeRegex(delimiter)}]*`;
        }
        continue;
      }
      source += escapeRegex(char);
    }
    return new RegExp(`^${source}$`);
  });

  return Object.freeze({ pattern: raw, regexes, test: (ability) => regexes.some((re) => re.test(normalizePermissionName(ability))) });
}

export function matchWildcard(pattern, ability, options = {}) {
  return compileWildcard(pattern, options).test(ability);
}
