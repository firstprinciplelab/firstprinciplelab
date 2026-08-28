#!/usr/bin/env node
'use strict';

import CommissioningReport from '../app/Identity/Commissioning/CommissioningReport.js';
import RecoveryDrill from '../app/Identity/Commissioning/RecoveryDrill.js';
import configuration from '../config/commissioning.js';

const report = new CommissioningReport({ root: process.cwd() });

await new RecoveryDrill({
  root: process.cwd(),
  backupFile: configuration.backupFile,
  restoreContextModule: configuration.restoreContextModule,
  required: true,
}).run({ report });

report.complete();
const output = await report.write(configuration.reportDirectory);

console.log(JSON.stringify(report.toJSON().summary, null, 2));
console.log(`Report: ${output.file}`);

process.exitCode = report.accepted ? 0 : 1;
