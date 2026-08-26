# Complete Enterprise Multi-Tenant Operations Workspace

This application is a production-oriented reference for tenant-isolated Live pages. It contains a dashboard, incident board, support room, activity timeline, upload finalization panel, and diagnostics page. Authentication and Access checks execute in action middleware; tenant identity is taken from server context; persistence and broadcast scope include the server-derived tenant room.

The application expects real RawNode services named `access`, `cache`, `events`, `events.store`, `live`, `live.metrics`, and `live.rooms`. Optional services degrade only where the component explicitly resolves them with `required = false`; security services fail closed.

Run its package tests with:

```bash
node --test applications/enterprise-workspace/tests/enterprise.test.js
```

Production deployment also requires Redis, trusted session/auth middleware, tenant-resolution middleware, protected upload negotiation/finalization endpoints, and real multi-node validation.
