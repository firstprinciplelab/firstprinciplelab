#!/usr/bin/env node
'use strict';

import { resolve } from 'node:path';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import { bootInstitutionalRuntime } from '../app/Identity/Runtime/InstitutionalRuntime.js';
import InstitutionalBackupService from '../app/Identity/Recovery/InstitutionalBackupService.js';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/institutional-restore.mjs <backup.json.gz> [--replace]');
const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, force: true });
const service = new InstitutionalBackupService({ repository: runtime.repository, config: runtime.config });
const inspected = await service.inspect(resolve(file));
const restored = await service.restore(resolve(file), { replace: process.argv.includes('--replace') });
process.stdout.write(`${JSON.stringify({ verified: inspected.sha256, restored }, null, 2)}\n`);
