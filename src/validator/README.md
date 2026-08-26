# RawNode Validator 3

RawNode Validator is a zero-dependency validation fabric for Node.js, browsers, workers, HTTP, WebSocket, RawNode Live, SDSPA, TCP, and UDP. Version 3 preserves the complete v2/legacy surface while adding a portable compiler, browser forms, server-authoritative reconciliation, integrity-verified build manifests, compatibility laboratories, and Validation Studio.

## Compatibility guarantee

The existing entry points remain stable:

```js
const {
  Validator,
  SchemaValidator,
  ValidatorManager,
} = require('validator');
```

`new SchemaValidator(schema)` still uses the legacy profile unless another profile is explicitly selected. Existing `validator`, `validator.schema`, and `validator.primitive` container bindings are preserved by the service provider. Universal and Studio services are additive under `validator.*` bindings.

## Universal validation

```js
import {
  Rule,
  Schema,
  UniversalValidatorManager,
} from 'validator/universal';

const schema = Schema.object({
  email: Rule.string().required().email().trim().lower(),
  age: Rule.integer().required().min(13).coerce(),
  password: Rule.string().required().minLength(12).sensitive(),
  password_confirmation: Rule.string().same('password'),
}).id('users.register').version('1.0.0').strict();

const validator = new UniversalValidatorManager({
  profile: 'strict',
  target: 'node',
});

const result = await validator.validateAsync(schema, input, {
  requestId,
  tenantId,
  signal,
});

if (result.fails()) {
  return result.toProblemDetails();
}

const data = result.validated();
```

Portable rules execute identically in Node, browsers, and workers. Rules requiring a database, network, stream, filesystem, or private server callback are marked as deferred in browser plans. Browser feedback is therefore fast, but the server remains authoritative.

## Browser forms

```js
import {
  BrowserValidationRuntime,
} from 'validator/browser';

const runtime = new BrowserValidationRuntime({
  mode: 'progressive',
  endpoint: '/__rawnode/validator/validate',
});

runtime.registerManifest(window.__REGISTER_VALIDATOR_MANIFEST__);
await runtime.start(document);
```

```html
<form data-rn-validator="users.register" data-validation-mode="hybrid">
  <div data-validation-summary hidden></div>

  <label>
    Email
    <input name="email" autocomplete="email">
  </label>
  <div data-validation-for="email" hidden></div>

  <button type="submit">Create account</button>
</form>
```

The browser controller tracks dirty, touched, visited, validating, pending, stale, valid, invalid, revision, authority, errors, and warnings. It adds native constraints, `aria-invalid`, `aria-describedby`, accessible summaries, cancellation, stale-response suppression, and focus-first-error behavior. The build-free RawNode asset graph under `resources/assets/js/validator` is self-contained and can be mapped with `config/importmap.validator.example.mjs`.

## Validation Studio

```js
const {
  ValidatorStudioManager,
} = require('validator/studio');

studio.registerSchema('users.register', schema, {
  version: '1.0.0',
});

studio.registerStory(
  'users.register.valid',
  'users.register',
  { email: 'person@example.com', age: 18 },
  { expected: { valid: true } },
);

const report = await studio.doctor();
const analysis = await studio.analyze('users.register');
const trace = await studio.trace('users.register', sampleInput);
```

Studio analyzes dependency graphs, browser/server capability splits, worker eligibility, wildcard pressure, manifest disclosure, cache pressure, slow rules, parity, stories, and behavioral compatibility. Its optional HTTP server is authenticated, loopback-only by default, bounded by payload and concurrency, and never starts implicitly.

## CLI

Standalone package CLI:

```bash
rawnode-validator doctor --json
rawnode-validator rules --json
rawnode-validator explain ./app/Validation/Schemas/RegisterSchema.js
rawnode-validator compatibility --json
rawnode-validator parity ./app/Validation/Schemas/RegisterSchema.js --data=@fixtures/register.json --json
rawnode-validator manifest:build ./app/Validation/Schemas/RegisterSchema.js --id=users.register --write
rawnode-validator manifest:verify --current
rawnode-validator studio:doctor --json
rawnode-validator studio:serve --host=127.0.0.1 --port=0
rawnode-validator make:validation-schema Users/Register
rawnode-validator make:validation-rule StrongPassword
rawnode-validator make:validation-story Users/RegisterValid --schema=users.register
```

RawNode Console receives the richer framework-aware command surface, including `validator:schema:list`, `validator:schema:show`, `validator:story:run`, `validator:parity`, manifest commands, Studio commands, and the `make:validation-*` generators.

## Package entry points

| Entry | Purpose |
|---|---|
| `validator` | Legacy + enterprise + universal integration surface |
| `validator/legacy` | Legacy constructors only |
| `validator/universal` | Environment-neutral compiler and runtime |
| `validator/browser` | Browser runtime and form controller |
| `validator/browser/boot` | Explicit browser auto-boot entry |
| `validator/browser/worker` | Web Worker validation entry |
| `validator/manifest` | Browser-safe manifest compiler and verifier |
| `validator/compatibility` | Public/behavioral/differential compatibility lab |
| `validator/studio` | Validation Studio runtime, definitions, analyzers, CLI |
| `validator/transports` | Remote protocol and HTTP/WS/Live/SDSPA/TCP/UDP bridges |
| `validator/http` | FormRequest and HTTP middleware |
| `validator/testing` | Built-in fakes |
| `validator/provider` | RawNode service provider |

## Profiles

- `legacy`: the unchanged compatibility default.
- `strict`: cloned input, strict schema behavior, safe object handling, and explicit async requirements.
- `enterprise`: strict behavior plus observability and enterprise budgets.
- `production`: opt-in fail-closed deployment policy, frozen registries, bounded queues/caches, required release checks, and reduced disclosure.
- `browser`: portable browser execution with server-deferred operations.

## Release gates

```bash
npm run check
npm test
npm run check:types
npm run bench:suite
npm pack --dry-run
```

The package checks syntax, conditional exports, browser boundaries, zero dependencies, TypeScript declarations, the v2 behavior baseline, differential parity, manifest security, Studio controls, queue/cache bounds, and browser import isolation.

See `docs/ARCHITECTURE.md`, `docs/UNIVERSAL_RUNTIME.md`, `docs/BROWSER_VALIDATION.md`, `docs/VALIDATION_STUDIO.md`, and `docs/ENVIRONMENT.md` for the complete design.
