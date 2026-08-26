#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const target = path.resolve(process.cwd(), process.argv[2] || '.env');
const source = await readFile(target, 'utf8');
const assignment = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const grouped = new Map();
const malformed = [];
const hashValues = [];

for (const [index, raw] of source.split(/\r?\n/).entries()) {
  const lineNumber = index + 1;
  if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
  const match = raw.match(assignment);
  if (!match) {
    malformed.push({ line: lineNumber, raw });
    continue;
  }
  const [, key, value] = match;
  const entries = grouped.get(key) || [];
  entries.push({ line: lineNumber, value: value.trim() });
  grouped.set(key, entries);
  if (value.trim().startsWith('#')) hashValues.push({ key, line: lineNumber });
}

const duplicates = [];
for (const [key, entries] of grouped) {
  if (entries.length < 2) continue;
  duplicates.push({
    key,
    conflicting: new Set(entries.map((entry) => entry.value)).size > 1,
    lines: entries.map((entry) => entry.line),
  });
}

const result = {
  ok: duplicates.length === 0 && malformed.length === 0 && hashValues.length === 0,
  file: target,
  assignments: Array.from(grouped.values()).reduce((sum, entries) => sum + entries.length, 0),
  uniqueKeys: grouped.size,
  duplicates,
  malformed,
  unquotedHashValues: hashValues,
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (!result.ok) process.exitCode = 1;
