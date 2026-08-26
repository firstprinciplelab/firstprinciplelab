'use strict';

import { createFaker, MemoryPersistenceAdapter } from '../src/index.js';

const persistence = new MemoryPersistenceAdapter();
const faker = createFaker({ seed: 'rawnode-faker-factory-example', persistence });

try {
  const PostFactory = faker.factory.define('DemoPost', ({ faker }) => ({
    id: faker.uuid(),
    title: faker.lorem.sentence(),
    body: faker.lorem.paragraph(),
  }));

  const UserFactory = faker.factory.define('DemoUser', ({ faker }) => ({
    ...faker.profile.user(),
    verified: true,
  }), {
    states: {
      admin: { role: 'admin', permissions: ['users.read', 'users.write'] },
      unverified: { verified: false },
    },
  });

  const result = await UserFactory
    .state('admin')
    .has(PostFactory, 'posts', { count: 2, foreignKey: 'userId' })
    .persistWith(persistence)
    .createChunked({ count: 25, chunkSize: 5, collect: true });

  console.log(JSON.stringify({
    created: result.count,
    chunks: result.chunks,
    sample: result.records?.[0],
  }, null, 2));
} finally {
  faker.close();
}
