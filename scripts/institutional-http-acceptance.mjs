#!/usr/bin/env node
'use strict';

import CommissioningReport from '../app/Identity/Commissioning/CommissioningReport.js';
import HttpAcceptanceProbe from '../app/Identity/Commissioning/HttpAcceptanceProbe.js';
import configuration from '../config/commissioning.js';

const report = new CommissioningReport({ root: process.cwd() });

await new HttpAcceptanceProbe({
  baseUrl: configuration.baseUrl,
  timeoutMs: configuration.requestTimeoutMs,
  required: true,
}).run({ report });

report.complete();
const output = await report.write(configuration.reportDirectory);

console.log(JSON.stringify(report.toJSON().summary, null, 2));
console.log(`Report: ${output.file}`);

process.exitCode = report.accepted ? 0 : 1;
