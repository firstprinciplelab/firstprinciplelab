'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { FakerRawMongoBridge } from '#rawmongo/studio';

export async function main() {
  const faker = {
    uuid: () => '00000000-0000-4000-8000-000000000001',
    name: { fullName: () => 'Ada Lovelace' },
    internet: { email: () => 'ada@example.test' },
  };
  const bridge = new FakerRawMongoBridge({ faker });
  const records = await bridge.preview(
    (runtime) => ({
      id: runtime.uuid(),
      name: runtime.name.fullName(),
      email: runtime.internet.email(),
    }),
    { count: 1 },
  );
  const value = records[0];
  assert.deepEqual(value, {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Ada Lovelace',
    email: 'ada@example.test',
  });
  print('faker-integration', value);
}

if (isMain(import.meta.url)) await main();
