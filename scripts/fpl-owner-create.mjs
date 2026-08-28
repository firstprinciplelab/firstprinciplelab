#!/usr/bin/env node
'use strict';

import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import { bootInstitutionalRuntime } from '../app/Identity/Runtime/InstitutionalRuntime.js';

function args(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith('--')) continue;
    const [key, inline] = value.slice(2).split('=', 2);
    result[key] = inline ?? argv[index + 1];
    if (inline == null) index += 1;
  }
  return result;
}

const options = args(process.argv.slice(2));
const rl = createInterface({ input, output });
try {
  const email = options.email || await rl.question('Owner email: ');
  const name = options.name || await rl.question('Owner name: ');
  const password = process.env.FPL_OWNER_PASSWORD || await rl.question('Owner password (input is visible; prefer FPL_OWNER_PASSWORD): ');
  const context = await loadInstitutionalContext({ modulePath: options['context-module'] });
  const runtime = await bootInstitutionalRuntime({ ...context, driver: options.driver, force: true });
  const owner = await runtime.identity.createOwner({ email, name, password, createdBy: 'fpl-owner-create' });
  output.write(`${JSON.stringify({ created: true, owner: { id: owner.id, email: owner.email, organizationId: owner.organizationId, roles: owner.roles } }, null, 2)}\n`);
} finally { rl.close(); }
