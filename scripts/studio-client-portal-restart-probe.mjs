#!/usr/bin/env node
'use strict';

import CommissioningRunner from '../app/Operations/Commissioning/CommissioningRunner.js';
import baseConfig from '../config/studio-commissioning.js';
import StudioPersistenceCheck from '../app/Operations/Commissioning/Studio/Checks/StudioPersistenceCheck.js';
import StudioRestartDurabilityCheck from '../app/Operations/Commissioning/Studio/Checks/StudioRestartDurabilityCheck.js';

const phase = process.argv.includes('--verify') ? 'verify' : 'prepare';
const config = Object.freeze({
  ...baseConfig,
  mode: 'restart',
  restart: Object.freeze({ ...baseConfig.restart, phase }),
});
const result = await new CommissioningRunner({
  config,
  checks: [new StudioPersistenceCheck(), new StudioRestartDurabilityCheck()],
}).run();
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.report.status === 'PASS' ? 0 : result.report.status === 'BLOCKED' ? 2 : 1;
