#!/usr/bin/env node
'use strict';

import CommissioningRunner from '../app/Operations/Commissioning/CommissioningRunner.js';
import baseConfig from '../config/studio-commissioning.js';
import StudioPersistenceCheck from '../app/Operations/Commissioning/Studio/Checks/StudioPersistenceCheck.js';
import StudioRecoveryReadinessCheck from '../app/Operations/Commissioning/Studio/Checks/StudioRecoveryReadinessCheck.js';

const config = Object.freeze({ ...baseConfig, mode: 'recovery' });
const result = await new CommissioningRunner({
  config,
  checks: [new StudioPersistenceCheck(), new StudioRecoveryReadinessCheck()],
}).run();
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.report.status === 'PASS' ? 0 : result.report.status === 'BLOCKED' ? 2 : 1;
