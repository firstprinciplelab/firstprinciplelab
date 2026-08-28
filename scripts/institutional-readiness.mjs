#!/usr/bin/env node
'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import configuration from '../config/commissioning.js';

const file = path.join(configuration.reportDirectory, 'latest.json');

try {
  const report = JSON.parse(await fs.readFile(file, 'utf8'));
  console.log(JSON.stringify({
    accepted: report.accepted,
    fingerprint: report.fingerprint,
    environment: report.environment,
    completedAt: report.completedAt,
    summary: report.summary,
  }, null, 2));

  process.exitCode = report.accepted ? 0 : 1;
} catch (error) {
  console.error(`No commissioning report is available at ${file}`);
  console.error(error.message);
  process.exitCode = 1;
}
