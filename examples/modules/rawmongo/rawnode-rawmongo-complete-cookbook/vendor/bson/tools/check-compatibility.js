#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const current = require('..');
const legacy = require('../src/compat/v1');

const legacyKeys = Object.keys(legacy);
assert.equal(legacyKeys.length, 31);
for (const key of legacyKeys) assert.ok(key in current, `missing legacy export ${key}`);

let seed = 0x5241574e;
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
function text() {
  const chars = Array.from('rawNODE09é中');
  let output = '';
  for (let index = 0, length = Math.floor(random() * 12); index < length; index++) output += chars[Math.floor(random() * chars.length)];
  return output;
}
function value(depth = 0) {
  const width = depth < 4 ? 13 : 9;
  switch (Math.floor(random() * width)) {
    case 0: return null;
    case 1: return random() < 0.5;
    case 2: return Math.floor(random() * 2_000_000_000) - 1_000_000_000;
    case 3: return (random() - 0.5) * 1e12;
    case 4: return text();
    case 5: return new Date(Math.floor(random() * 2e12));
    case 6: return Buffer.from(Array.from({ length: Math.floor(random() * 20) }, () => Math.floor(random() * 256)));
    case 7: return new legacy.ObjectId(Buffer.from(Array.from({ length: 12 }, () => Math.floor(random() * 256))));
    case 8: return legacy.Long.fromString(String(BigInt(Math.floor(random() * 1e9)) * 10_000_000n));
    case 9: return Array.from({ length: Math.floor(random() * 6) }, () => value(depth + 1));
    case 10: {
      const output = {};
      for (let index = 0, length = Math.floor(random() * 6); index < length; index++) output[`k${index}_${text()}`] = value(depth + 1);
      return output;
    }
    case 11: return legacy.Decimal128.fromString((random() * 1000).toFixed(4));
    default: return new RegExp(`a${Math.floor(random() * 9)}`, random() < 0.5 ? 'i' : 'm');
  }
}

const iterations = Math.max(1, Number(process.env.BSON_COMPAT_ITERATIONS) || 1000);
for (let index = 0; index < iterations; index++) {
  const document = {};
  for (let field = 0, count = 1 + Math.floor(random() * 8); field < count; field++) document[`field_${field}`] = value();
  const before = legacy.serialize(document);
  const after = current.serialize(document);
  assert.ok(Buffer.from(before).equals(Buffer.from(after)), `serialized bytes changed at fixture ${index}`);
  assert.equal(current.calculateObjectSize(document), legacy.calculateObjectSize(document), `size changed at fixture ${index}`);
}

process.stdout.write(`Compatibility verified across ${iterations} generated documents and all 31 legacy exports\n`);
