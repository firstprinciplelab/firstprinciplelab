#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import { commandCatalogueSnapshot, validateCommandCatalogue } from '../commands/catalog/index.js';

const report = validateCommandCatalogue({ throw: false });
if (!report.ok) {
  process.stderr.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = 1;
} else {
  const expected = `${JSON.stringify(commandCatalogueSnapshot(), null, 2)}\n`;
  const actual = await readFile(new URL('../COMMAND_CATALOGUE.json', import.meta.url), 'utf8').catch(() => '');
  if (actual !== expected) {
    process.stderr.write('COMMAND_CATALOGUE.json is missing or stale. Run: node tools/build-command-catalogue.js\n');
    process.exitCode = 1;
  } else {
    process.stdout.write(`Command catalogue: OK (${report.commandCount} commands)\n`);
  }
}
