# Rule Authoring

A universal rule contract declares:

- canonical name and version
- execution phase and kind
- targets and capabilities
- async and worker-safe behavior
- determinism and side effects
- batching and cache policy
- privacy classification
- code, status, severity, and message
- dependency arguments
- validation, normalization, or transformation callback

Portable rules must not access Node globals, the DOM, process state, filesystem, sockets, databases, or application secrets. Server-only rules should include `server-authoritative` and their concrete capability such as `database` or `network`.

Custom rules should be exercised with the rule contract harness, differential fixtures, cancellation, deadline, manifest disclosure, and performance-budget tests.
