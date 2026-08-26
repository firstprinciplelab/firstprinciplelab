# RawNode Faker 1.x → 2.0 Migration

RawNode Faker 2 is a deliberate engine replacement, not a patch on the old singleton. Preserve the old module in version control, then place this module at `src/faker/` in the RawNode framework tree. The shipped source is ESM-native and does not need an npm dependency.

## 1. Register RawNode import aliases

**File**: `package.json`

**Anchor**: Locate this exact block:

```json
    "#logger": "./src/logger/index.js",
    "#logger/*": "./src/logger/*",
```

**Action**: Insert after it:

**Payload**:

```json
    "#faker": "./src/faker/index.js",
    "#faker/integration": "./src/faker/integration/index.js",
    "#faker/schema": "./src/faker/schema/index.js",
    "#faker/factory": "./src/faker/factory/index.js",
    "#faker/scenario": "./src/faker/scenario/index.js",
    "#faker/stream": "./src/faker/stream/index.js",
    "#faker/testing": "./src/faker/testing/index.js",
    "#faker/*": "./src/faker/*",
```

## 2. Export the provider through the framework provider barrel

**File**: `src/foundation/providers/index.js`

**Anchor**: Locate this exact block:

```js
import { JwtServiceProvider } from "./JwtServiceProvider.js";   
import { SessionServiceProvider } from "./SessionServiceProvider.js";
import { MongoServiceProvider } from "./MongoServiceProvider.js";
```

**Action**: Replace it with:

**Payload**:

```js
import { JwtServiceProvider } from "./JwtServiceProvider.js";   
import { FakerServiceProvider } from "#faker/integration";
import { SessionServiceProvider } from "./SessionServiceProvider.js";
import { MongoServiceProvider } from "./MongoServiceProvider.js";
```

**File**: `src/foundation/providers/index.js`

**Anchor**: Locate this exact block:

```js
    HashServiceProvider,
    JwtServiceProvider,
    SessionServiceProvider,
    MongoServiceProvider,
```

**Action**: Replace it with:

**Payload**:

```js
    HashServiceProvider,
    JwtServiceProvider,
    FakerServiceProvider,
    SessionServiceProvider,
    MongoServiceProvider,
```

Apply that exact replacement to both the named `export { ... }` block and the `export default { ... }` block in the file.

## 3. Register the provider in application configuration

**File**: `config/app.js`

**Anchor**: Locate this exact line:

```js
import { SessionServiceProvider } from '../src/foundation/providers/SessionServiceProvider.js'
```

**Action**: Insert before it:

**Payload**:

```js
import { FakerServiceProvider } from '#faker/integration';
```

**File**: `config/app.js`

**Anchor**: Locate this exact block:

```js
        // ...
        SessionServiceProvider, // 👈 MUST BE HERE
```

**Action**: Replace it with:

**Payload**:

```js
        // ...
        FakerServiceProvider,
        SessionServiceProvider, // 👈 MUST BE HERE
```

The provider has priority `6`, after configuration/events are available and before persistence-heavy application providers. It binds one shared application instance while retaining `createFaker()` for isolated tests, workers, tenants, and seed runs.

## 4. Optional application configuration

The module works without an application config file. For environment-controlled limits, copy the shipped `config/faker.js` to the RawNode application’s `config/faker.js`. The service provider reads it through `config.get('faker')`.

Important production defaults include bounded cache bytes/items, bounded event replay bytes/cardinality, safe synthetic markers, exact or distributed uniqueness, streaming generation budgets, and metrics.

## 5. Replace old entry-point usage

**File**: Any application file importing the old constructor

**Anchor**: Locate this exact block:

```js
const Faker = require('./src');
const faker = new Faker();
```

**Action**: Replace it with:

**Payload**:

```js
import { createFaker } from '#faker';

const faker = createFaker();
```

For the application singleton, resolve it from RawNode instead:

**File**: Any provider, controller, seeder, command, or test using the application container

**Anchor**: Locate this exact line:

```js
const faker = new Faker();
```

**Action**: Replace it with:

**Payload**:

```js
const faker = app.resolve('faker');
```

## 6. Replace import-time profile access

The old profile module generated one object when the module was imported. Version 2 generates a fresh coherent profile on every call.

**File**: Any consumer reading the old profile object

**Anchor**: Locate this exact line:

```js
const profile = faker.profile;
```

**Action**: Replace it with:

**Payload**:

```js
const profile = faker.profile.user();
```

Other coherent profiles are available as `faker.profile.customer()`, `faker.profile.employee()`, and `faker.profile.admin()`.

## 7. Replace global seed state

**File**: Any test or seeder mutating a shared faker seed

**Anchor**: Locate this exact line:

```js
faker.seed(seed);
```

**Action**: Replace it with:

**Payload**:

```js
const scopedFaker = faker.withSeed(seed);
```

Use `scopedFaker` in that test or seed operation, then call `scopedFaker.close()` when the scope ends. The application singleton remains unchanged.

## 8. Adopt factories for RawMongo seeders

**File**: Any seeder that builds a large in-memory array before insertion

**Anchor**: Locate this exact block:

```js
const records = Array.from({ length: count }, () => faker.profile.user());
await collection.insertMany(records);
```

**Action**: Replace it with:

**Payload**:

```js
const UserFactory = faker.factory.define('ApplicationUser', ({ faker }) => (
  faker.profile.user()
));

await UserFactory
  .persistWith(collection)
  .createChunked({
    count,
    chunkSize: 1_000,
    collect: false,
  });
```

This keeps generated and persisted records bounded by the configured chunk rather than total dataset size.

## 9. Validation commands

Run these from the module root after integration:

```text
node --test
node ./bin/rawnode-faker.js doctor
node ./bin/rawnode-faker.js preview profile.user --count=3 --seed=migration-check
node ./bin/rawnode-faker.js scenario commerce.checkout --itemCount=3 --seed=migration-check
```

The RawNode provider additionally binds:

```text
command.faker.doctor
command.faker.preview
command.faker.scenario
command.faker.seed
command.faker.export
command.faker.metrics
```
