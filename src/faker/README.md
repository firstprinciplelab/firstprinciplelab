# RawNode Faker 2

RawNode Faker is a zero-dependency synthetic-data engine for deterministic tests, coherent fixtures, high-volume seeders, demos, load generation, RawMongo factories, and scenario-driven integration tests.

It is ESM-first, instance-safe, locale-aware, schema-driven, stream-native, bounded in memory, observable, and built only on Node.js primitives.

## What changed

The old module exposed useful generators but coupled them to singleton state, mixed CommonJS and ESM, generated `profile` once at module import, kept unbounded event history, carried unrelated HTTP/filesystem behavior in the faker core, and shipped placeholder tests.

Version 2 replaces those internals with:

- Per-instance secure, deterministic, hybrid, and sequence random engines.
- Reproducible clocks and serializable random snapshots.
- Locale fallback, versioned datasets, tenant overlays, and domain registration.
- Fluent schemas with dependencies, computed fields, nested objects, arrays, transforms, refinements, defaults, optional/nullable fields, validation, and unique fields.
- Laravel-style factories with counts, states, sequences, parent/child relationships, callbacks, persistence adapters, and RawMongo-compatible bulk persistence.
- Lazy object-mode streams with backpressure, generation budgets, `AbortSignal`, JSONL, JSON, and CSV exporters.
- Coherent scenarios such as SaaS signup, checkout, blog conversations, and chat rooms.
- Bounded LRU/TTL cache, scoped uniqueness, Redis/cache adapters, and Bloom-filter approximate uniqueness.
- Metrics, Prometheus text output, bounded event replay, diagnostics, and a RawNode service provider/facade.
- Safe synthetic markers for payment/account-shaped demo data.
- A zero-dependency CLI and Node built-in test suite.

## Basic use

```js
import faker, { createFaker } from '#faker';

const user = faker.profile.user();

const deterministic = createFaker({
  seed: 'acceptance-suite-42',
  locale: 'en',
});

console.log(deterministic.profile.user());
```

`createFaker()` is the production foundation. The default `faker` export is only a convenience facade.

## Deterministic scopes

```js
const suite = createFaker({ seed: 'suite-a' });
const tenant = suite.scope('acme');
const isolated = suite.fork('worker-3');

const snapshot = isolated.snapshot();
const first = isolated.profile.user();
isolated.restore(snapshot);
const replayed = isolated.profile.user();
```

The same seed, locale, clock, and call order produce the same values. Deterministic instances use a stable reference clock unless `now` or `referenceDate` is provided.

```js
const faker = createFaker({
  seed: 'release-fixtures',
  now: new Date('2026-01-01T00:00:00Z'),
});
```

## Locale packs and tenant overlays

```js
const faker = createFaker({ seed: 'locale-demo', locale: 'es-MX' });

faker.registerLocale('rw', {
  fallback: 'en',
  version: '1.0.0',
  data: {
    names: {
      firstNames: ['Amahoro', 'Keza'],
      lastNames: ['Uwimana', 'Mugisha'],
    },
  },
});

faker.extendLocale('en', {
  productNouns: ['Tenant Console', 'Audit Ledger'],
}, { namespace: 'enterprise-tenant' });

const tenantFaker = faker.scope('enterprise-tenant');
```

Resolution follows exact locale, language locale, declared fallback, and default locale. Datasets are immutable after resolution and caches are invalidated when a locale or overlay changes.

## Fluent schemas

```js
import { defineSchema, field } from '#faker/schema';

const UserSchema = defineSchema('User', {
  id: field.uuid(),
  firstName: field.string(({ faker }) => faker.name.firstName()),
  lastName: field.string(({ faker }) => faker.name.lastName()),

  fullName: field.computed(
    ['firstName', 'lastName'],
    ({ record }) => `${record.firstName} ${record.lastName}`,
  ),

  email: field
    .email(({ faker, record }) => faker.internet.email(record))
    .unique({ scope: 'users:email' }),

  age: field.integer({ min: 18, max: 80 }),
  tags: field.array(field.string(({ faker }) => faker.lorem.word()), {
    min: 1,
    max: 5,
  }),
  internalNote: field.string().optional(0.9),
});

const user = UserSchema.generate(faker);
const validation = UserSchema.validate(user);
```

Async generators and transforms use `generateAsync()`.

```js
const RemoteSchema = defineSchema('Remote', {
  value: field.custom(async ({ faker }) => faker.random.token(16)),
});

const record = await RemoteSchema.generateAsync(faker);
```

### JSON Schema inference

Existing API contracts can become generation and validation plans without duplicating field definitions:

```js
import { FakerSchema } from '#faker/schema';

const TicketSchema = FakerSchema.fromJSONSchema('Ticket', {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'email', 'code', 'subject'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    email: { type: 'string', format: 'email' },
    code: { type: 'string', pattern: '^[A-Z]{3}-\\d{6}$' },
    subject: { type: 'string', 'x-faker': 'lorem.sentence' },
  },
});

const ticket = TicketSchema.generate(faker);
TicketSchema.validate(ticket);
```

Supported inference includes objects, required/optional fields, arrays, enums, constants, nullable unions, ranges, string lengths, common formats, defaults, safe regular-expression subsets, uniqueness, dependencies, and `x-faker` method paths. Unsupported regex groups/alternation fail explicitly instead of silently producing invalid values.

## Laravel-style factories

```js
const UserFactory = faker.factory.define('User', ({ faker }) => ({
  id: faker.uuid(),
  ...faker.profile.user(),
}), {
  states: {
    admin: ({ faker }) => ({
      role: 'admin',
      permissions: faker.dataset('permissions'),
    }),
    unverified: { verified: false },
  },
});

const users = await UserFactory
  .count(50)
  .state('admin')
  .sequence({ plan: 'starter' }, { plan: 'business' })
  .makeAsync();
```

Relationships are fluent:

```js
const CompanyFactory = faker.factory.define('Company', ({ faker }) => (
  faker.business.company()
));

const PostFactory = faker.factory.define('Post', ({ faker }) => (
  faker.content.article()
));

const employee = await UserFactory
  .for(CompanyFactory, 'company', { foreignKey: 'companyId' })
  .has(PostFactory, 'posts', { count: 3, foreignKey: 'userId' })
  .makeAsync();
```

### RawMongo persistence

```js
import { RawMongoPersistenceAdapter } from '#faker/factory';

const adapter = new RawMongoPersistenceAdapter(UserModel);

const created = await UserFactory
  .persistWith(adapter)
  .count(10_000)
  .create();
```

The adapter recognizes `create`, `insertOne`, `insertMany`, `insert`, `save`, and RawMongo-style `table(collection)` targets. Bulk generation yields between bounded slices rather than holding the event loop continuously.

For datasets that must never be collected in one array, persist bounded chunks:

```js
const result = await UserFactory
  .persistWith(adapter)
  .createChunked({
    count: 5_000_000,
    chunkSize: 1_000,
    collect: false,
    signal: abortController.signal,
    onProgress: ({ created, total }) => logger.info({ created, total }),
  });
```

## Streaming and backpressure

```js
const stream = faker.stream(UserSchema, {
  count: 1_000_000,
  highWaterMark: 32,
  budgetMs: 4,
  maxPerSlice: 1_000,
  signal: abortController.signal,
});

for await (const user of stream) {
  await consume(user);
}
```

Export without collecting records in one array:

```js
await faker.export(UserSchema, {
  count: 1_000_000,
  format: 'jsonl',
  path: 'storage/faker/users.jsonl',
});

await faker.export('commerce.product', {
  count: 100_000,
  format: 'csv',
  headers: ['id', 'sku', 'name', 'price', 'currency'],
  path: 'storage/faker/products.csv',
});
```

## Scenarios

```js
const checkout = await faker.scenario.run('commerce.checkout', {
  itemCount: 4,
  status: 'paid',
});

const signup = await faker.scenario.run('saas.signup');
const article = await faker.scenario.run('blog.withComments', { comments: 25 });
const room = await faker.scenario.run('chat.room', { members: 20, messages: 500 });
```

Custom scenarios receive the active faker instance, options, seed, and tenant.

```js
faker.scenario.register('support.ticket', ({ faker, options }) => ({
  ticket: {
    id: `ticket_test_${faker.random.string(16)}`,
    subject: faker.lorem.sentence(),
    priority: options.priority || 'normal',
  },
  requester: faker.profile.customer(),
}));
```

## Custom generators and domain packs

```js
faker.extend('billing.invoiceNumber', ({ faker, tenant }, prefix = 'INV') => {
  return `${prefix}-${tenant || 'global'}-${faker.random.string(12)}`;
});

const invoice = faker.custom.generate('billing.invoiceNumber');
```

A generator receives `faker`, `random`, `locale`, `tenant`, `dataset()`, and `unique()` through its context.

```js
faker.registerDomain('healthcareDemo', (instance) => ({
  appointment() {
    return {
      id: instance.uuid(),
      scheduledAt: instance.date.future({ years: 1 }),
      synthetic: true,
    };
  },
}));
```

## Distributed uniqueness

```js
import { RedisUniqueAdapter, UniqueRegistry } from '#faker';

const unique = new UniqueRegistry({
  adapter: new RedisUniqueAdapter(app.redis(), {
    prefix: 'acme:faker:unique:',
    ttlMs: 86_400_000,
  }),
});

const faker = createFaker({ uniqueRegistry: unique });
```

For very large runs where bounded memory matters more than exactness, use `BloomUniqueAdapter` and inspect `estimatedFalsePositiveRate()`.

## Cache and reproducibility

```js
const expensive = await faker.cached(
  'demo:document',
  () => faker.lorem.paragraphs(100),
  { ttlMs: 60_000, namespace: 'docs' },
);
```

The built-in cache is item- and byte-bounded, TTL-aware, LRU-evicted, and deduplicates concurrent producers.

For values shared through RawNode Cache, use the two-level seed/locale/tenant-aware memoizer:

```js
const document = await faker.remember(
  ['docs', documentId],
  () => buildExpensiveSyntheticDocument(),
  { ttlMs: 60_000, namespace: 'documents' },
);

await faker.forget(['docs', documentId], { namespace: 'documents' });
```

The service provider automatically uses the RawNode `cache` binding as L2 when available. L1 remains byte/item bounded, and concurrent producers are deduplicated.

## Observability

```js
faker.events.onPattern('faker:**', (eventName, metadata) => {
  app.logger.debug(eventName, metadata);
});

console.log(faker.metrics.snapshot());
console.log(faker.metrics.prometheus());
console.log(faker.doctor());
```

Generated values are not emitted in operational events by default. Event replay, error history, cache capacity, and uniqueness scopes are bounded.

## RawNode provider and facade

```js
import { FakerServiceProvider, FakerFacade } from '#faker/integration';

// config/app.js
export default {
  providers: [FakerServiceProvider],
};

const faker = app.faker();
const sameInstance = app.resolve('faker');

FakerFacade.setApplication(app);
const user = FakerFacade.profile.user();
```

Bindings:

- `faker`
- `faker.factory`
- `faker.schema`
- `faker.scenario`
- `faker.metrics`
- `command.faker.doctor`
- `command.faker.preview`
- `command.faker.scenario`
- `command.faker.seed`
- `command.faker.export`
- `command.faker.metrics`

The provider can select exact uniqueness through RawNode Cache or Redis with `faker.unique.driver`, forwards bounded operational events to the framework event bus, and closes owned state during application teardown.

## CLI

```text
rawnode-faker preview profile.user --count=5 --seed=demo
rawnode-faker preview User --count=20 --seed=acceptance
rawnode-faker scenario commerce.checkout --itemCount=4 --seed=checkout
rawnode-faker export profile.user --count=100000 --format=jsonl --out=storage/faker/users.jsonl
rawnode-faker make:factory User
rawnode-faker make:schema User
rawnode-faker seed database/factories/UserFactory.js --count=10000 --chunk-size=1000
rawnode-faker locales
rawnode-faker factories
rawnode-faker schemas
rawnode-faker scenarios
rawnode-faker doctor
rawnode-faker bench --count=100000
```

## Safety

Payment cards, account numbers, tokens, sessions, tracking numbers, and similar values are explicitly marked as synthetic by default. Sensitive custom generators must be registered with `sensitive: true` and are blocked unless `safety.allowSensitive` is enabled.

Synthetic fixtures are for tests, demos, development, documentation, and controlled load generation. They are not real identities and should not be used to impersonate people or bypass production validation.

## Tests

```text
node --test
node --test --experimental-test-coverage
```

The suite covers deterministic replay, domain coherence, fluent and JSON Schema compilation/validation, async fields, factory states and relationships, chunked persistence, locale overlays, safety, distributed uniqueness, memoization, bounded event replay, service-provider integration, scenarios, backpressure, aborts, JSONL/CSV export, cache limits, and CLI behavior.

Runnable examples live in `examples/`, while exact Anchor/Action/Payload framework integration steps are in `MIGRATION.md`.

## Further operational documentation

- `MIGRATION.md` — exact RawNode Anchor/Action/Payload integration changes.
- `docs/ARCHITECTURE.md` — component boundaries and lifecycle.
- `docs/OPERATIONS.md` — capacity, clustered uniqueness, observability, and shutdown.
- `docs/SECURITY.md` — synthetic-data safety and extension policy.
- `docs/BENCHMARKING.md` — repeatable regression methodology.
