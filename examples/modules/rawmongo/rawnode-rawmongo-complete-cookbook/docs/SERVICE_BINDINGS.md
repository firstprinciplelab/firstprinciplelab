# RawMongo Service Bindings

## Foundation provider

The current Foundation `RawMongoServiceProvider` is the canonical RawNode application provider. It binds the following fixed keys, then may bind legacy exports, enterprise exports, namespaced exports, health tags, middleware tags, and command tags according to configuration.

| Provider | Binding | Role |
|---|---|---|
| Foundation provider | `mongo` | Canonical RawNode binding |
| Foundation provider | `rawmongo` | Canonical RawNode binding |
| Foundation provider | `mongo.manager` | Canonical RawNode binding |
| Foundation provider | `rawmongo.manager` | Canonical RawNode binding |
| Foundation provider | `mongo.settings` | Canonical RawNode binding |
| Foundation provider | `mongo.config` | Canonical RawNode binding |
| Foundation provider | `mongo.connection` | Canonical RawNode binding |
| Foundation provider | `mongo.connections` | Canonical RawNode binding |
| Foundation provider | `mongoClient` | Canonical RawNode binding |
| Foundation provider | `mongo.client` | Canonical RawNode binding |
| Foundation provider | `rawmongo.client` | Canonical RawNode binding |
| Foundation provider | `database.client` | Canonical RawNode binding |
| Foundation provider | `db` | Canonical RawNode binding |
| Foundation provider | `database` | Canonical RawNode binding |
| Foundation provider | `mongo.db` | Canonical RawNode binding |
| Foundation provider | `mongo.collection` | Canonical RawNode binding |
| Foundation provider | `mongo.admin` | Canonical RawNode binding |
| Foundation provider | `mongo.validator` | Canonical RawNode binding |
| Foundation provider | `mongo.schema` | Canonical RawNode binding |
| Foundation provider | `mongo.schema.manager` | Canonical RawNode binding |
| Foundation provider | `database.schema` | Canonical RawNode binding |
| Foundation provider | `mongo.migrator` | Canonical RawNode binding |
| Foundation provider | `mongo.gridfs` | Canonical RawNode binding |
| Foundation provider | `mongo.startSession` | Canonical RawNode binding |
| Foundation provider | `mongo.withSession` | Canonical RawNode binding |
| Foundation provider | `mongo.transaction` | Canonical RawNode binding |
| Foundation provider | `mongo.watch` | Canonical RawNode binding |
| Foundation provider | `mongo.health.check` | Canonical RawNode binding |
| Foundation provider | `health.mongo` | Canonical RawNode binding |
| Foundation provider | `mongo.health` | Canonical RawNode binding |
| Foundation provider | `mongo.health.all` | Canonical RawNode binding |
| Foundation provider | `mongo.readiness` | Canonical RawNode binding |
| Foundation provider | `mongo.liveness` | Canonical RawNode binding |
| Foundation provider | `mongo.inspect` | Canonical RawNode binding |
| Foundation provider | `mongo.metrics` | Canonical RawNode binding |
| Foundation provider | `mongo.metrics.all` | Canonical RawNode binding |
| Foundation provider | `mongo.diagnostics` | Canonical RawNode binding |
| Foundation provider | `mongo.diagnostics.all` | Canonical RawNode binding |
| Foundation provider | `mongo.prometheus` | Canonical RawNode binding |
| Foundation provider | `mongo.prometheus.all` | Canonical RawNode binding |
| Foundation provider | `mongo.doctor` | Canonical RawNode binding |
| Foundation provider | `mongo.middleware.context` | Canonical RawNode binding |
| Foundation provider | `middleware.mongo.context` | Canonical RawNode binding |
| Foundation provider | `middleware.mongo` | Canonical RawNode binding |
| Foundation provider | `mongo.context` | Canonical RawNode binding |
| Foundation provider | `MongoContext` | Canonical RawNode binding |
| Foundation provider | `runMongoContext` | Canonical RawNode binding |
| Foundation provider | `getMongoContext` | Canonical RawNode binding |
| Foundation provider | `setMongoContextValue` | Canonical RawNode binding |
| Foundation provider | `RawMongo` | Canonical RawNode binding |
| Foundation provider | `rawmongo.api` | Canonical RawNode binding |
| Foundation provider | `BSON` | Canonical RawNode binding |

## Standalone provider

The standalone module provider is useful when embedding RawMongo outside the complete Foundation provider. Its fixed bindings are:

| Provider | Binding | Role |
|---|---|---|
| Standalone provider | `mongoClient` | Embedding binding |
| Standalone provider | `rawmongo` | Embedding binding |
| Standalone provider | `rawmongo.client` | Embedding binding |
| Standalone provider | `rawmongo.manager` | Embedding binding |
| Standalone provider | `rawmongo.connection` | Embedding binding |
| Standalone provider | `rawmongo.db` | Embedding binding |
| Standalone provider | `rawmongo.model` | Embedding binding |
| Standalone provider | `rawmongo.diagnostics` | Embedding binding |
| Standalone provider | `database.manager` | Embedding binding |
| Standalone provider | `rawmongo.resources` | Embedding binding |
| Standalone provider | `rawmongo.descriptors` | Embedding binding |
| Standalone provider | `rawmongo.tracer` | Embedding binding |
| Standalone provider | `rawmongo.flight` | Embedding binding |
| Standalone provider | `rawmongo.fieldProtector` | Embedding binding |
| Standalone provider | `rawmongo.audit.chain` | Embedding binding |
| Standalone provider | `rawmongo.audit.ledger` | Embedding binding |
| Standalone provider | `rawmongo.audit` | Embedding binding |
| Standalone provider | `rawmongo.unitOfWork` | Embedding binding |
| Standalone provider | `rawmongo.outbox.dispatcher` | Embedding binding |
| Standalone provider | `db` | Embedding binding |
| Standalone provider | `database` | Embedding binding |
| Standalone provider | `mongo.admin` | Embedding binding |
| Standalone provider | `mongo.gridfs` | Embedding binding |
| Standalone provider | `mongo.migrator` | Embedding binding |
| Standalone provider | `mongo.schema` | Embedding binding |
| Standalone provider | `database.schema` | Embedding binding |
| Standalone provider | `rawmongo.metrics` | Embedding binding |
| Standalone provider | `rawmongo.health` | Embedding binding |
| Standalone provider | `rawmongo.types.generator` | Embedding binding |

## Application helpers

| Helper | Resolution | Contract |
|---|---|---|
| `app.mongo()` | `resolve('mongo')` | Returns the Foundation Mongo manager. |
| `app.db(name)` | `app.mongo().db(name)` when available | Returns the selected database handle or manager fallback. |
| `app.cache()` | `resolve('cache')` | Used only when query caching is configured. |
| `app.events()` | `resolve('events')` | Used for lifecycle/domain integration when available. |
| `app.auth()` / `app.security()` | Container services | Authorization and security context must remain outside database trust decisions. |

## Request context

The Foundation provider binds `mongo.middleware.context`, `middleware.mongo.context`, and `middleware.mongo`. The middleware is responsible for deriving trusted request metadata according to the current configuration—connection selection, tenant, request ID, correlation ID and trace ID—and running the request in `MongoContext`. Header-derived connection or tenant values must not be trusted unless the corresponding trust option is explicitly enabled.
