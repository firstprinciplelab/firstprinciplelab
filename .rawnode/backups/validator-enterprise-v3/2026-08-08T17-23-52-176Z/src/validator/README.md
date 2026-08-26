# RawNode Validator 2

RawNode Validator 2 is a zero-dependency validation platform for Node.js that preserves the complete v1 validator surface while adding an immutable schema compiler, fluent rules, request validation, infrastructure adapters, multi-protocol middleware, bounded execution, observability, worker isolation, and evidence-based email-domain validation.

## Compatibility first

Existing code continues to use the legacy engine by default:

```js
const { SchemaValidator } = require('validator');

const validator = new SchemaValidator({
  email: 'required|string|email',
  password: { required: true, type: 'string', minLength: 8 },
});

const result = validator.validate({
  email: 'team@rawnode.org',
  password: 'rawnode-fast',
});
```

The root exports `Validator`, `SchemaValidator`, and `EmailDomainValidator` exactly as before. The captured v1 API manifest is validated in CI, and `profile: 'legacy'` remains the default.

## Compiled fluent validation

```js
import {
  ValidatorManager,
  Rule,
  Schema,
} from 'validator';

const manager = new ValidatorManager({ profile: 'enterprise' });

const registration = Schema.object({
  email: Rule.email()
    .required()
    .trim()
    .lowercase()
    .unique('users', 'email'),

  age: Rule.integer()
    .required()
    .coerce()
    .between(18, 120),

  profile: Rule.object({
    name: Rule.string().required().trim().minLength(2),
    roles: Rule.array(Rule.string()).required().distinct(),
  }).required(),
}).stripUnknown().id('registration.v2').version('2');

const validator = manager.make(registration);
const result = await validator.validateAsync(input, {
  tenantId: request.tenantId,
  user: request.user,
  signal: request.signal,
  transport: 'http',
});

if (result.fails()) {
  return response.status(422).json(result.toProblemDetails());
}

const data = result.validated();
```

Schemas are normalized and compiled once into immutable execution plans. The same plan drives synchronous, asynchronous, cooperative, and worker execution.

## Profiles

| Profile | Default intent | Unknown keys | Input mutation | Async policy |
|---|---|---:|---:|---|
| `legacy` | Exact v1 compatibility | Preserve | Compatible | Legacy skip |
| `strict` | Safe application validation | Strip | No | Requires `validateAsync()` |
| `enterprise` | Bounded, observable production validation | Error | No | Requires `validateAsync()` |

Use a profile per manager:

```js
const strict = new ValidatorManager({ profile: 'strict' });
const enterprise = new ValidatorManager({ profile: 'enterprise' });
```

## Form requests

```js
import { FormRequest, Rule, Schema } from 'validator/http';

export default class CreateUserRequest extends FormRequest {
  authorize() {
    return this.request.user?.can?.('users.create') === true;
  }

  prepareForValidation(data) {
    return { ...data, email: data.email?.trim() };
  }

  rules() {
    return Schema.object({
      name: Rule.string().required().trim().minLength(2),
      email: Rule.email().required().normalizeEmail().unique('users', 'email'),
    }).stripUnknown();
  }
}
```

The HTTP integration provides `createValidationMiddleware()`, request helpers, RFC problem-details responses, session error flashing, and safe validated input.

## Multi-protocol validation

The same schema can validate HTTP bodies, WebSocket events, TCP messages, UDP datagrams, jobs, and event payloads:

```js
import {
  createWebSocketValidationMiddleware,
  createTcpValidationMiddleware,
  createUdpValidationMiddleware,
} from 'validator/http';
```

## Database rules

`unique` and `exists` are asynchronous and adapter-backed. RawNode includes `RawMongoValidationAdapter`, which supports tenant/team scope, soft-delete scope, and ignored records.

```js
manager.registerAdapter('database', new RawMongoValidationAdapter({ db }));
```

Injected adapters stay application-scoped and are never converted into global mutable plugin state.

## Results and errors

Every enterprise validation returns a `ValidationResult` with:

- `isValid`, `passes()`, and `fails()`
- `validated()` and `safe().only()/except()`
- `ErrorBag` access through `first()`, `all()`, `fields()`, and `messages()`
- stable issue codes, rules, paths, severity, status, expected type, and metadata
- RFC problem details and JSON:API error conversion
- profile, schema ID, timing, input-budget, and execution metadata

Legacy results retain `isValid`, `errors`, `sanitizedData`, and `benchmark`.

## Email validation tiers

`EmailDomainValidator` separates syntax, policy, domain evidence, and deliverability evidence:

```js
const email = new EmailDomainValidator({
  profile: 'enterprise',
  mode: 'domain',
});

const result = await email.validate('team@rawnode.org', {
  tier: 'domain',
  signal,
});

await email.close();
```

Results retain the original `valid`, `invalid`, `unknown`, and `untrusted` statuses plus `spf` and `dmarc`, while adding confidence, reason codes, checks, MX evidence, warnings, and duration. SMTP reachability is not represented as proof of mailbox existence.

## CLI

```bash
validator doctor --json
validator rules --json
validator explain ./schemas/user.js
validator check-schema ./schemas/user.js
validator make:rule CorporateDomain
validator make:request CreateUser
validator make:validator Registration
validator bench --loops=50000 --json
```

## Package subpaths

```js
import { FormRequest } from 'validator/http';
import { ValidatorFake, FakeDatabaseAdapter } from 'validator/testing';
import ValidatorServiceProvider from 'validator/provider';
import config from 'validator/config';
import { SchemaValidator } from 'validator/legacy';
```

Both CommonJS and ESM entry points are published, together with first-party TypeScript declarations.

## Quality gates

```bash
npm run check
npm test
npm run check:types
npm run ci:zero-deps
npm run doctor
npm run bench
```

The test suite covers compatibility, compilation, fluent schemas, async adapters, workers, streams, HTTP, FormRequest, WebSocket/TCP/UDP middleware, localization, email lifecycle, security limits, cancellation, provider bindings, package exports, CLI behavior, and strict declaration consumption.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Rule catalogue](docs/RULES.md)
- [Security and limits](docs/SECURITY.md)
- [HTTP and transport integration](docs/INTEGRATIONS.md)
- [Email-domain validation](docs/EMAIL-VALIDATION.md)
- [Framework integration](docs/FRAMEWORK-INTEGRATION.md)
- [Compatibility contract](COMPATIBILITY.md)
- [Upgrade guide](UPGRADE.md)
