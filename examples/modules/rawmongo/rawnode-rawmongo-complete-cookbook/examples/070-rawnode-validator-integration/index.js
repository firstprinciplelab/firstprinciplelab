'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawNodeValidatorAdapter } from '#rawmongo/orm';

export async function main() {
  const validator = {
    async validateAsync(data) { return { value: data, errors: [] }; },
  };
  const adapter = new RawNodeValidatorAdapter(validator);
  const schema = { email: { type: String, required: true } };
  const result = await adapter.validateAsync({ email: 'ada@example.test' }, schema);
  assert.equal(result.email, 'ada@example.test');
  await assert.rejects(
    adapter.validateAsync({}, schema),
    (error) => /required/i.test(error.message),
  );
  print('rawnode-validator-integration', result);
}

if (isMain(import.meta.url)) await main();
