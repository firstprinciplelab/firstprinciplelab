// scripts/env-doctor.js

import fs from 'node:fs/promises';

const file = process.argv[2] || '.env';
const text = await fs.readFile(file, 'utf8');

const seen = new Map();
const duplicates = [];
const values = new Map();

for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
  const line = rawLine.trim();

  if (!line || line.startsWith('#')) continue;

  const eq = line.indexOf('=');
  if (eq <= 0) continue;

  const key = line.slice(0, eq).trim();
  const value = line.slice(eq + 1).trim();

  if (seen.has(key)) {
    duplicates.push({
      key,
      firstOccurrence: seen.get(key),
      repeatedOccurrence: index + 1,
    });
  } else {
    seen.set(key, index + 1);
  }

  values.set(key, value);
}

const required = [
  'APP_KEY',
  'DB_NAME',
  'SESSION_SECRET',
  'HASH_PEPPER',
  'AUTH_PASSWORD_PEPPER',
  'JWT_SECRET',
  'ACCESS_ENABLED',
  'ACCESS_GUARD',
];

const missing = required.filter((key) => !values.get(key));

const weak = [];
for (const key of ['APP_KEY', 'SESSION_SECRET', 'JWT_SECRET']) {
  const value = String(values.get(key) || '');
  if (!value || value.includes('change_me') || value.includes('rawnode-dev-secret')) {
    weak.push(key);
  }
}

const contradictory = [];

if (values.get('APP_ENV') === 'production' && values.get('APP_DEBUG') === 'true') {
  contradictory.push('APP_ENV=production with APP_DEBUG=true');
}

if (values.get('APP_ENV') === 'production' && values.get('SESSION_SECURE') !== 'true') {
  contradictory.push('APP_ENV=production with SESSION_SECURE not true');
}

if (values.get('APP_ENV') === 'production' && values.get('AUTH_EXPOSE_DEV_RESET_URL') === 'true') {
  contradictory.push('APP_ENV=production with AUTH_EXPOSE_DEV_RESET_URL=true');
}

console.log(JSON.stringify({
  file,
  ok: duplicates.length === 0 && missing.length === 0 && weak.length === 0 && contradictory.length === 0,
  duplicates,
  missing,
  weak,
  contradictory,
}, null, 2));

if (duplicates.length || missing.length || weak.length || contradictory.length) {
  process.exitCode = 1;
}