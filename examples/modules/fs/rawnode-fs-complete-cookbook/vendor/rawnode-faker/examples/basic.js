'use strict';

import { createFaker } from '../src/index.js';

const faker = createFaker({
  seed: 'rawnode-faker-basic-example',
  locale: 'en',
  now: '2026-01-01T00:00:00.000Z',
});

try {
  const customer = faker.profile.customer();
  const product = faker.commerce.product();

  console.log(JSON.stringify({ customer, product }, null, 2));
} finally {
  faker.close();
}
