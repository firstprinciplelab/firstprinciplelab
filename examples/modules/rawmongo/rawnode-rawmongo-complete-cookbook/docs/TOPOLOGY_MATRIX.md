# RawMongo Topology and Capability Matrix

| Capability | Offline memory | Standalone | Replica set | Sharded/mongos | Notes |
|---|---|---|---|---|---|
| BSON, query compilation, model metadata, schema planning | Yes | Yes | Yes | Yes | No server needed for offline portions. |
| CRUD and indexes | Memory semantics | Yes | Yes | Yes | Live behavior requires a server. |
| Sessions | Memory test semantics | Server capability dependent | Yes | Yes | Use explicit cleanup. |
| Retryable reads | Scripted/offline classification | Deployment dependent | Yes when supported | Yes when supported | One shared deadline/retry budget; delivery state still controls safety. |
| Retryable writes | Scripted/offline classification | Do not assume | Yes when supported | Yes when supported | Never blindly retry an acknowledged or outcome-unknown write. |
| Multi-document transactions | Test adapter only | No guarantee | Yes | Yes | Always gate by `client.capabilities().transactions`. |
| Change streams | Test/analysis only | No guarantee | Yes | Yes | Resume token/checkpoint lifecycle must be persisted deliberately. |
| Secondary read preference | Not meaningful | Not meaningful | Yes | Yes | Use with an explicit staleness/consistency policy. |
| Majority read/write concern | Test shape only | Deployment dependent | Meaningful | Meaningful | Confirm server support and operational cost. |
| GridFS | Memory/source tests | Yes | Yes | Yes | Streaming and cleanup are still required. |
| Sharding commands and shard-key policy | No | No | No | Yes | Queries and writes must respect shard-key design. |
| Load-balanced service pinning | No | No | No | Deployment specific | Use only with a compatible load-balanced deployment. |
| TLS/authentication | No | Optional | Optional | Optional | Environment-gated; trust material must be explicit. |

## Required environment variables

- `RAWMONGO_INTEGRATION_URI` or `MONGO_URI`: standalone-or-better suite.
- `RAWMONGO_REPLICA_SET_URI`: transactions and replica-set capabilities.
- `RAWMONGO_SHARDED_URI`: sharded topology suite.
- `RAWMONGO_TLS_URI` or `RAWMONGO_AUTH_URI`: TLS/authentication suite.
- `RAWMONGO_TLS_CA_FILE`: optional CA file for the TLS suite.

## Capability-first pattern

```js
const capabilities = client.capabilities();

if (!capabilities.transactions) {
  throw new Error('This workflow requires a transaction-capable topology.');
}

await client.withTransaction(async (session) => {
  // Every operation receives { session }.
});
```

Do not infer topology guarantees from a URI string alone. Connect, inspect the selected topology and negotiated capabilities, and fail the workflow before performing partial writes when a required capability is absent.
