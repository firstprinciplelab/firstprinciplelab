#!/usr/bin/env node
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const typesRoot = path.join(root, 'types');
const files = walk(typesRoot).filter((file) => file.endsWith('.d.ts'));
const errors = [];

if (!files.length) errors.push('No declaration files were found.');

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  if (!source.trim()) errors.push(`${relative(file)} is empty.`);
  if (/\bdeclare\s+module\s+["']\*['"]/.test(source)) errors.push(`${relative(file)} contains an unsafe catch-all module declaration.`);
  checkBalanced(source, file);
  checkLocalSpecifiers(source, file);
}

const rootTypes = path.join(typesRoot, 'index.d.ts');
if (!fs.existsSync(rootTypes)) errors.push('types/index.d.ts is missing.');
else {
  const source = fs.readFileSync(rootTypes, 'utf8');
  for (const symbol of ['Application', 'RawRequest', 'RawResponse', 'Router', 'HttpError']) {
    if (!new RegExp(`\\b${symbol}\\b`).test(source)) errors.push(`types/index.d.ts does not expose ${symbol}.`);
  }
}

if (errors.length) {
  process.stderr.write(`${errors.map((error) => `- ${error}`).join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} declaration files and their local targets: OK\n`);
}

function walk(directory, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(target, output);
    else output.push(target);
  }
  return output;
}

function relative(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

function checkLocalSpecifiers(source, file) {
  const pattern = /(?:from\s+|import\s*)["'](\.{1,2}\/[^"']+)["']/g;
  let match;
  while ((match = pattern.exec(source))) {
    const base = path.resolve(path.dirname(file), match[1]);
    const withoutJs = base.endsWith('.js') ? base.slice(0, -3) : base;
    const candidates = [base, `${base}.d.ts`, `${withoutJs}.d.ts`, path.join(base, 'index.d.ts'), path.join(withoutJs, 'index.d.ts')];
    if (!candidates.some((candidate) => fs.existsSync(candidate))) {
      errors.push(`${relative(file)} references missing declaration ${match[1]}.`);
    }
  }
}

function checkBalanced(source, file) {
  const stack = [];
  const pairs = { ')': '(', ']': '[', '}': '{' };
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    const next = source[index + 1];
    if (lineComment) { if (char === '\n') lineComment = false; continue; }
    if (blockComment) { if (char === '*' && next === '/') { blockComment = false; index++; } continue; }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && next === '/') { lineComment = true; index++; continue; }
    if (char === '/' && next === '*') { blockComment = true; index++; continue; }
    if (char === '"' || char === "'" || char === '`') { quote = char; continue; }
    if (char === '(' || char === '[' || char === '{') stack.push(char);
    else if (pairs[char]) {
      if (stack.pop() !== pairs[char]) { errors.push(`${relative(file)} has unbalanced '${char}'.`); return; }
    }
  }
  if (stack.length) errors.push(`${relative(file)} has unclosed declaration delimiters.`);
}
