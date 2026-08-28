#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import { bootInstitutionalRuntime } from '../app/Identity/Runtime/InstitutionalRuntime.js';
import InstitutionalBackupService from '../app/Identity/Recovery/InstitutionalBackupService.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, force: true });
const service = new InstitutionalBackupService({ repository: runtime.repository, config: runtime.config });
const result = await service.create({ label: process.argv[2] || 'manual' });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
