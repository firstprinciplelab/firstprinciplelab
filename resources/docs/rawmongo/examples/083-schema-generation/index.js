'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoMakeSchemaCommand } from '#rawmongo/console';

export async function main() {
    const command = new RawMongoMakeSchemaCommand({ root: process.cwd() });
assert.equal(command.signature.startsWith('make:schema {name}'), true);
assert.equal(command.signature.includes('{--no-timestamps}'), true);
print('schema-generation', { signature: command.signature, description: command.description });
  }

  if (isMain(import.meta.url)) await main();
