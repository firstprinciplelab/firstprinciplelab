#!/usr/bin/env node
'use strict';

import config from '../config/file-commissioning.js';
import CommissioningRunner from '../app/Operations/Commissioning/CommissioningRunner.js';
import { createFileArtifactAcceptanceChecks } from '../app/Operations/Commissioning/Files/FileArtifactAcceptanceSuite.js';

const runner = new CommissioningRunner({ config, checks: createFileArtifactAcceptanceChecks() });
const { report, artifacts } = await runner.run();
console.log(JSON.stringify({
  runId: report.runId,
  mode: report.mode,
  status: report.status,
  summary: report.summary,
  reportDirectory: artifacts.directory,
  reportSha256: report.contentHash,
}, null, 2));
process.exitCode = report.status === 'PASS' ? 0 : report.status === 'BLOCKED' ? 2 : 1;
