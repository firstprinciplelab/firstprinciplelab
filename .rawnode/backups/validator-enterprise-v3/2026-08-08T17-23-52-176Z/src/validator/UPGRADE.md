# Upgrade Guide: v1 to v2

## No-change upgrade

Existing applications can upgrade without changing schema code:

```js
const { SchemaValidator } = require('validator');
const validator = new SchemaValidator(existingSchema);
```

The default profile is `legacy`, so current validation, sanitization, plugins, and error handling remain in place.

## Opt into strict mode

```js
const validator = new SchemaValidator(schema, { profile: 'strict' });
```

Strict mode changes these defaults:

- input is cloned rather than mutated;
- unknown keys are stripped;
- HTML escaping is not applied as storage sanitization;
- unknown schema rules fail at compile time;
- asynchronous rules require `validateAsync()`.

## Opt into enterprise mode

```js
const manager = new ValidatorManager({
  profile: 'enterprise',
  limits: { deadlineMs: 5000, maxErrors: 100 },
});
```

Enterprise mode also rejects unknown keys, enables metrics/events, applies bounded execution, and rejects unsafe object descriptors.

## Move gradually to fluent schemas

Legacy:

```js
const schema = {
  email: 'required|string|email',
  age: { type: 'number', min: 18 },
};
```

Fluent:

```js
const schema = Schema.object({
  email: Rule.email().required().trim().lowercase(),
  age: Rule.integer().coerce().min(18),
}).stripUnknown();
```

Both forms compile into the same internal execution plan in strict/enterprise mode.

## Async infrastructure rules

Register a database adapter, then use `validateAsync()`:

```js
manager.registerAdapter('database', new RawMongoValidationAdapter({ db }));
const schema = { email: Rule.email().unique('users', 'email') };
const result = await manager.validateAsync(schema, input, context);
```

Calling `validate()` on an async schema throws `ValidationAsyncRequiredError` rather than silently producing incomplete validation.

## Sanitization

Legacy mode keeps current trim-and-HTML-escape behavior. Strict and enterprise mode separate normalization, coercion, validation, sanitization, and output encoding. Encode HTML in RawNode View at render time instead of storing encoded values.

## Framework import map

When the complete validator directory is mounted inside the ESM RawNode framework, map `#validator` to `index.mjs`. See `docs/FRAMEWORK-INTEGRATION.md`.
