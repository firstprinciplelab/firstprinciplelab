# Release Checklist

- [ ] `npm run check`
- [ ] `npm test`
- [ ] `npm run check:types`
- [ ] v2 surface probe passes
- [ ] v2 behavioral baseline has zero changes
- [ ] portable differential corpus passes
- [ ] browser boundary contains no Node/CommonJS primitives
- [ ] manifest disclosure scanner passes
- [ ] all queues and caches expose item and byte ceilings
- [ ] cancellation and deadlines are tested
- [ ] production manifest verifies with no drift
- [ ] Studio remains disabled or loopback-only in production
- [ ] worker and adapter health is ready
- [ ] memory reaches a stable plateau under soak tests
- [ ] event-loop p99 remains inside the application budget
- [ ] `npm pack --dry-run` contains every declared export and declaration
