# Testing Strategy

The suite uses Node's built-in test runner and has no runtime dependencies.

Coverage areas:

- captured v1 API contract;
- legacy object/pipe/nested/default/sanitization/plugin behavior;
- fluent compilation and cache reuse;
- nested paths, arrays, conditions, cross-field rules, refinements, transformations, and schema composition;
- database adapters and tenancy scopes;
- worker parity and serialization rejection;
- batch and async-stream backpressure;
- HTTP, FormRequest, and WebSocket/TCP/UDP integration;
- localization and attribute labels;
- email tiers, DNSSEC policy, disposable domains, and lifecycle cleanup;
- prototype pollution, accessor properties, input/error budgets, AbortSignal, and deadlines;
- CommonJS/ESM exports, CLI, zero dependencies, and strict TypeScript consumption.

Testing utilities are exported from `validator/testing`.
