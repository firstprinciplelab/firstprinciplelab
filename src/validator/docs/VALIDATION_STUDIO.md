# Validation Studio

Validation Studio is a control plane for schemas, rules, stories, manifests, parity, and runtime diagnostics.

## Definitions

- `ValidationSchemaDefinition`: stable ID, semantic version, schema, target policy, browser policy, metadata, and tags.
- `ValidationRuleDefinition`: custom rule contract and capability metadata.
- `ValidationStoryDefinition`: schema, input, context, and expected outcome.

## Analyzers

- Dependency graph, missing references, and cycles.
- Browser/server capability coverage and deferred operations.
- Worker safety and portability.
- Sensitive disclosure and manifest validation.
- Rule cost, asynchronous work, wildcard pressure, compiler cache, workers, and metrics.

## Optional Studio server

The server is not started during provider registration or boot. It binds only to loopback unless remote binding is explicitly authorized. Every request requires a bearer token and is constrained by body bytes, concurrency, headers, and a deadline.

## Browser component

`<rawnode-validator-studio>` can consume Studio APIs to inspect schemas, manifests, analyses, validation results, and parity. It lives in the explicit Studio browser asset and is not included in ordinary form validation.
