#!/usr/bin/env node
'use strict';

import CommissioningRunner from '../app/Operations/Commissioning/CommissioningRunner.js';
import baseConfig from '../config/studio-commissioning.js';
import ClientActorReadinessCheck from '../app/Operations/Commissioning/Studio/Checks/ClientActorReadinessCheck.js';
import ClientProjectionIsolationCheck from '../app/Operations/Commissioning/Studio/Checks/ClientProjectionIsolationCheck.js';
import ClientHttpAcceptanceCheck from '../app/Operations/Commissioning/Studio/Checks/ClientHttpAcceptanceCheck.js';

const config = Object.freeze({ ...baseConfig, mode: 'acceptance', allowMutations: false });
const result = await new CommissioningRunner({
  config,
  checks: [
    new ClientActorReadinessCheck(),
    new ClientProjectionIsolationCheck(),
    new ClientHttpAcceptanceCheck(),
  ],
}).run();
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.report.status === 'PASS' ? 0 : result.report.status === 'BLOCKED' ? 2 : 1;
