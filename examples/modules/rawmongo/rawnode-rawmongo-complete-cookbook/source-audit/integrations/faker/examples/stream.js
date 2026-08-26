'use strict';

import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createFaker } from '../src/index.js';

const faker = createFaker({ seed: 'rawnode-faker-stream-example' });
let count = 0;

const sink = new Writable({
  objectMode: true,
  write(record, _encoding, callback) {
    count++;
    if (!record?.id || record.synthetic !== true) {
      callback(new Error('Unexpected synthetic record shape.'));
      return;
    }
    callback();
  },
});

try {
  await pipeline(
    faker.stream('profile.user', {
      count: 10_000,
      highWaterMark: 32,
      budgetMs: 4,
      maxPerSlice: 500,
    }),
    sink,
  );

  console.log(JSON.stringify({ count, health: faker.health() }, null, 2));
} finally {
  faker.close();
}
