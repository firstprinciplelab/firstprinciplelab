# HTTP and Multi-Protocol Integration

## HTTP middleware

```js
import { createValidationMiddleware, Rule, Schema } from 'validator/http';

const validateUser = createValidationMiddleware(
  Schema.object({
    name: Rule.string().required().trim().minLength(2),
    email: Rule.email().required().normalizeEmail(),
  }).stripUnknown(),
  { manager, source: 'body' },
);
```

On success, middleware adds:

- `req.validationResult`
- `req.validated()`
- `req.safe()`

On failure it can return RFC problem details, flash errors and old input to a session, or call an application-provided handler.

## FormRequest lifecycle

1. `authorize()`
2. `validationData()`
3. `prepareForValidation()`
4. `rules()` / `messages()` / `attributes()`
5. compiled async validation
6. `after()` callbacks
7. `passedValidation()` or `failedValidation()`

## Request prototype helper

`attachValidationHelpers()` installs an async `request.validate()` helper without coupling the validator core to the HTTP implementation.

## WebSocket, TCP, and UDP

```js
const validateWs = createWebSocketValidationMiddleware(manager, eventSchema);
const validateTcp = createTcpValidationMiddleware(manager, packetSchema);
const validateUdp = createUdpValidationMiddleware(manager, datagramSchema);
```

Each middleware returns a `ValidationResult`, calls the next handler with validated data, or throws a structured `MESSAGE_VALIDATION_FAILED` error.

## Database adapter

`RawMongoValidationAdapter` applies collection/column filters, ignored IDs, soft-delete scope, tenant scope, and team scope. Custom adapters implement `unique(query)` and `exists(query)`.
