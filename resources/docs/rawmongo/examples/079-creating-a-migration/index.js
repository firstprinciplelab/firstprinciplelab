'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoMakeMigrationCommand } from '#rawmongo/console';

export async function main() {
    const command = new RawMongoMakeMigrationCommand({ root: process.cwd() });
assert.equal(command.signature.startsWith('make:migration {name}'), true);
const parsed = command.signature.includes('{--create=}') && command.signature.includes('{--schema=}');
assert.equal(parsed, true);
print('creating-a-migration', { signature: command.signature, description: command.description });
  }

  if (isMain(import.meta.url)) await main();
