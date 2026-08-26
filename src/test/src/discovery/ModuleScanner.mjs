'use strict';

const IMPORT_PATTERNS = [
  /\bimport\s+(?:[^'";]+?\s+from\s+)?(['"])(.*?)\1/g,
  /\bexport\s+(?:\*|\{[^}]*\})\s+from\s+(['"])(.*?)\1/g,
  /\bimport\s*\(\s*(['"])(.*?)\1\s*\)/g,
  /\brequire\s*\(\s*(['"])(.*?)\1\s*\)/g,
];

function maskComments(source) {
  let output = '';
  let index = 0;
  let state = 'code';
  let quote = '';
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (state === 'line') {
      if (char === '\n') { state = 'code'; output += '\n'; } else output += ' ';
      index++;
      continue;
    }
    if (state === 'block') {
      if (char === '*' && next === '/') { output += '  '; index += 2; state = 'code'; }
      else { output += char === '\n' ? '\n' : ' '; index++; }
      continue;
    }
    if (state === 'string') {
      output += char;
      if (char === '\\') { output += next || ''; index += 2; continue; }
      if (char === quote) state = 'code';
      index++;
      continue;
    }
    if (char === '/' && next === '/') { output += '  '; index += 2; state = 'line'; continue; }
    if (char === '/' && next === '*') { output += '  '; index += 2; state = 'block'; continue; }
    if (char === '"' || char === "'" || char === '`') { state = 'string'; quote = char; output += char; index++; continue; }
    output += char;
    index++;
  }
  return output;
}

export function scanModuleSpecifiers(source) {
  const masked = maskComments(String(source || ''));
  const output = new Set();
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(masked))) if (match[2]) output.add(match[2]);
  }
  return Array.from(output);
}
