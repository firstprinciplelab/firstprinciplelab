'use strict';

import { createFaker } from '../src/index.js';

const faker = createFaker({ seed: 'rawnode-faker-scenario-example' });

try {
  const checkout = await faker.scenario.run('commerce.checkout', {
    itemCount: 4,
    status: 'paid',
  });

  const signup = await faker.scenario.run('saas.signup');

  console.log(JSON.stringify({ checkout, signup }, null, 2));
} finally {
  faker.close();
}
