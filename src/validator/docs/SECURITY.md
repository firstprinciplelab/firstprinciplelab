# Security

## Input controls

The universal and enterprise guards bound input depth, aggregate keys, array items, string bytes, total bytes, wildcard matches, errors, rule executions, and deadlines. They reject prototype-pollution keys, accessors, and cycles according to profile policy.

Unicode policy can observe or reject malformed surrogate pairs and non-normalized input without silently mutating compatibility profiles.

## Disclosure controls

Browser manifests omit deferred rule arguments, function bodies, database collections, queries, private source paths, credentials, secrets, and sensitive metadata. Field identifiers such as `password` remain valid schema paths and are not confused with secret values.

## Admission controls

Async schedulers, worker queues, remote validation, Studio requests, compiler caches, metrics, and histories are bounded by count and bytes. External adapters receive cancellation and deadline context.

## Redaction

Sensitive data must not be attached to logs, metrics labels, events, traces, Studio history, worker error messages, or remote diagnostics. Rule definitions can mark fields and rule metadata as sensitive.
