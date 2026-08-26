#!/usr/bin/env node
'use strict';
const packageJson = require('../package.json');
const fields = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const violations = fields.filter((field) => packageJson[field] && Object.keys(packageJson[field]).length > 0);
if (violations.length) {
  process.stderr.write(`Zero-dependency violation: ${violations.join(', ')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Zero-dependency contract: OK\n');
}
