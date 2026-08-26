// scripts/demo-faker.js

import { createFaker, defineSchema, field, MemoryPersistenceAdapter } from '#faker';

const persistence = new MemoryPersistenceAdapter();

const faker = createFaker({
  seed: 'complete-demo',
  locale: 'en',
  persistence,
});

try {
  faker.extend('billing.invoiceNumber', ({ faker, tenant }, prefix = 'INV') => {
    return `${prefix}-${tenant || 'global'}-${faker.random.string(8).toUpperCase()}`;
  });

  const UserSchema = defineSchema('DemoUserSchema', {
    id: field.uuid(),
    name: field.string(({ faker }) => faker.name.fullName()),
    email: field.email(({ faker }) => faker.internet.email()).unique('demo:user:email'),
    role: field.enum(['customer', 'admin']).default('customer'),
    synthetic: field.boolean().default(true),
  });

  const PostFactory = faker.factory.define('DemoPost', ({ faker }) => ({
    id: faker.uuid(),
    title: faker.lorem.sentence(),
    body: faker.lorem.paragraph(),
    synthetic: true,
  }));

  const UserFactory = faker.factory.define(
    'DemoUser',
    ({ faker }) => {
      const user = UserSchema.generate(faker);

      return {
        ...user,
        invoiceNumber: faker.custom.generate('billing.invoiceNumber', 'RN'),
        created_at: new Date(),
      };
    },
    {
      persistence,
      states: {
        admin: {
          role: 'admin',
          permissions: ['users.read', 'users.write'],
        },
      },
      override: true,
    },
  );

  const result = await UserFactory
    .state('admin')
    .has(PostFactory, 'posts', { count: 2, foreignKey: 'userId' })
    .createChunked({
      count: 10,
      chunkSize: 5,
      collect: true,
      onProgress: ({ created }) => console.log(`created ${created}`),
    });

  const scenario = await faker.scenario.run('commerce.checkout', {
    itemCount: 3,
    status: 'paid',
  });

  await faker.export('commerce.product', {
    count: 25,
    format: 'jsonl',
    path: './storage/faker/demo-products.jsonl',
  });

  console.log(JSON.stringify({
    usersCreated: result.count,
    sampleUser: result.records[0],
    scenario,
    metrics: faker.metrics.snapshot(),
    health: faker.health(),
  }, null, 2));
} finally {
  faker.close();
}