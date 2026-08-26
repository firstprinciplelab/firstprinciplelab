'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataDefinitionValidator } from '#rawmongo/studio';

export async function main() {
    const validator = new DataDefinitionValidator();
const report = await validator.validate({ kind: 'model', id: 'users', collection: 'users', fields: { name: { type: 'string', required: true } }, indexes: [], relations: {}, tenancy: { enabled: false } });
assert.equal(typeof report.ok, 'boolean');
print('data-studio-linting', report);
  }

  if (isMain(import.meta.url)) await main();
