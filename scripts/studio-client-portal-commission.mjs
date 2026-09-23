#!/usr/bin/env node
'use strict';

import CommissioningRunner from '../app/Operations/Commissioning/CommissioningRunner.js';
import config from '../config/studio-commissioning.js';
import { studioClientPortalAcceptanceChecks } from '../app/Operations/Commissioning/Studio/StudioClientPortalAcceptanceSuite.js';

const result = await new CommissioningRunner({
  config,
  checks: studioClientPortalAcceptanceChecks(),
}).run();

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.report.status === 'PASS'
  ? 0
  : result.report.status === 'BLOCKED'
    ? 2
    : 1;
