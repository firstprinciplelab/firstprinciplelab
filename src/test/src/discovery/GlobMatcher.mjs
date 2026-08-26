'use strict';

function escapeRegex(value) { return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&'); }

export function expandBraces(pattern) {
  const match = /\{([^{}]+)\}/.exec(pattern);
  if (!match) return [pattern];
  const output = [];
  for (const part of match[1].split(',')) {
    for (const expanded of expandBraces(`${pattern.slice(0, match.index)}${part}${pattern.slice(match.index + match[0].length)}`)) output.push(expanded);
  }
  return output;
}

export function globToRegExp(pattern, { nocase = process.platform === 'win32' } = {}) {
  const input = String(pattern).replace(/\\/g, '/').replace(/^\.\//, '');
  let source = '^';
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (char === '*') {
      if (input[index + 1] === '*') {
        index++;
        if (input[index + 1] === '/') { index++; source += '(?:.*/)?'; }
        else source += '.*';
      } else source += '[^/]*';
      continue;
    }
    if (char === '?') { source += '[^/]'; continue; }
    if (char === '[') {
      const close = input.indexOf(']', index + 1);
      if (close !== -1) {
        let content = input.slice(index + 1, close);
        if (content.startsWith('!')) content = `^${content.slice(1)}`;
        source += `[${content}]`;
        index = close;
        continue;
      }
    }
    source += escapeRegex(char);
  }
  return new RegExp(`${source}$`, nocase ? 'i' : '');
}

export class GlobMatcher {
  constructor(patterns = [], options = {}) {
    this.patterns = patterns.flatMap(expandBraces).map((pattern) => ({ pattern, regex: globToRegExp(pattern, options) }));
  }
  matches(value) {
    const normalized = String(value).replace(/\\/g, '/').replace(/^\.\//, '');
    return this.patterns.some(({ regex }) => regex.test(normalized));
  }
}
