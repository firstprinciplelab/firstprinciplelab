#!/usr/bin/env node
'use strict';

import CommissioningRunner from '../app/Operations/Commissioning/CommissioningRunner.js';
import config from '../config/multi-actor-commissioning.js';
import { multiActorAcceptanceChecks } from '../app/Operations/Commissioning/Onboarding/MultiActorAcceptanceSuite.js';

const runner = new CommissioningRunner({ config, checks: multiActorAcceptanceChecks() });
const result = await runner.run();
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.report.status === 'PASS' ? 0 : result.report.status === 'BLOCKED' ? 2 : 1;
