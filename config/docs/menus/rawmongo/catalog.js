'use strict';

// config/docs/menus/rawmongo/catalog.js
// Generated from RawMongo Official Documentation Blueprint v2.
// Source bundle SHA-256: f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1
// Blueprint SHA-256: 2617f7bc78935ebdc2bf3fc05bf8c0fc63b50be65ef09c39eed956bfb58ecebe
// Config bundle SHA-256: 07c6202c8b4101c4f59c1b9eccd6511ed72a018d6d1eca70f657cfaa1fdb12eb

import { deepFreeze } from '../menu-utils.js';

export const RAWMONGO_DOCS_SCHEMA_VERSION = 2;
export const RAWMONGO_DOCS_SOURCE_REVISION = 'f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1';
export const RAWMONGO_DOCS_BLUEPRINT_REVISION = '2617f7bc78935ebdc2bf3fc05bf8c0fc63b50be65ef09c39eed956bfb58ecebe';
export const RAWMONGO_DOCS_CONFIG_REVISION = '07c6202c8b4101c4f59c1b9eccd6511ed72a018d6d1eca70f657cfaa1fdb12eb';

export const RAWMONGO_DOCS_PAGE_TYPES = deepFreeze([
  'tutorial', 'concept', 'how-to', 'module', 'operation', 'reference', 'internal', 'migration',
]);
export const RAWMONGO_DOCS_STATUSES = deepFreeze([
  'stable', 'advanced', 'operational', 'internal', 'generated', 'compatibility',
]);
export const RAWMONGO_DOCS_CONTENT_STATUSES = deepFreeze([
  'planned', 'draft', 'review', 'published', 'deprecated', 'blocked',
]);

export const RAWMONGO_DOCS_BOOKS = deepFreeze([
  {
    "key": "start",
    "id": "rawmongo-book-start",
    "label": "Book I — Start Here",
    "shortLabel": "Start Here",
    "icon": "tabler-rocket",
    "description": "Reach a correct RawMongo result immediately and choose the right learning path.",
    "order": 10,
    "publicationPhase": 1
  },
  {
    "key": "tutorial",
    "id": "rawmongo-book-tutorial",
    "label": "Book II — Progressive Article Platform Tutorial",
    "shortLabel": "Article Platform Tutorial",
    "icon": "tabler-school",
    "description": "Learn RawMongo through one coherent application from connection to replica-set deployment.",
    "order": 20,
    "publicationPhase": 2
  },
  {
    "key": "concepts",
    "id": "rawmongo-book-concepts",
    "label": "Book III — Core Concepts",
    "shortLabel": "Core Concepts",
    "icon": "tabler-brain",
    "description": "Understand RawMongo boundaries, ownership, guarantees, and recovery semantics.",
    "order": 30,
    "publicationPhase": 1
  },
  {
    "key": "bson",
    "id": "rawmongo-book-bson",
    "label": "Book IV — BSON for RawMongo Developers",
    "shortLabel": "BSON for RawMongo",
    "icon": "tabler-binary",
    "description": "Use BSON correctly at the RawMongo boundary without duplicating the full RawBSON manual.",
    "order": 40,
    "publicationPhase": 1
  },
  {
    "key": "driver",
    "id": "rawmongo-book-driver",
    "label": "Book V — Native Driver",
    "shortLabel": "Native Driver",
    "icon": "tabler-database",
    "description": "Use MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, pools, and the wire protocol.",
    "order": 50,
    "publicationPhase": 2
  },
  {
    "key": "reliability",
    "id": "rawmongo-book-reliability",
    "label": "Book VI — Operation Runtime & Reliability",
    "shortLabel": "Reliability",
    "icon": "tabler-shield-check",
    "description": "Reason about deadlines, admission, delivery, retries, backpressure, and post-acknowledgement behavior.",
    "order": 60,
    "publicationPhase": 3
  },
  {
    "key": "orm",
    "id": "rawmongo-book-orm",
    "label": "Book VII — ORM & Application Data Layer",
    "shortLabel": "ORM & Application Data",
    "icon": "tabler-cube",
    "description": "Build fluent application models, queries, relations, validation, tenancy, caching, and generated types.",
    "order": 70,
    "publicationPhase": 2
  },
  {
    "key": "enterprise",
    "id": "rawmongo-book-enterprise",
    "label": "Book VIII — Enterprise Persistence",
    "shortLabel": "Enterprise Persistence",
    "icon": "tabler-building-bank",
    "description": "Coordinate Unit of Work, identity maps, domain events, outbox, audit, and failure recovery.",
    "order": 80,
    "publicationPhase": 3
  },
  {
    "key": "schema",
    "id": "rawmongo-book-schema",
    "label": "Book IX — Schema, Migrations & Deployment Evolution",
    "shortLabel": "Schema & Migrations",
    "icon": "tabler-schema",
    "description": "Manage desired state, migrations, manifests, online evolution, and durable backfills.",
    "order": 90,
    "publicationPhase": 3
  },
  {
    "key": "studio",
    "id": "rawmongo-book-studio",
    "label": "Book X — Data Studio Manual",
    "shortLabel": "Data Studio",
    "icon": "tabler-tools",
    "description": "Design, validate, analyze, preview, test, and operate RawMongo through its control plane.",
    "order": 100,
    "publicationPhase": 4
  },
  {
    "key": "integrations",
    "id": "rawmongo-book-integrations",
    "label": "Book XI — RawNode Framework Integration",
    "shortLabel": "Framework Integration",
    "icon": "tabler-plug-connected",
    "description": "Integrate RawMongo with RawNode Foundation and surrounding primitive modules.",
    "order": 110,
    "publicationPhase": 2
  },
  {
    "key": "production",
    "id": "rawmongo-book-production",
    "label": "Book XII — Production & Enterprise Operations",
    "shortLabel": "Production & Operations",
    "icon": "tabler-building-factory-2",
    "description": "Deploy, secure, observe, size, migrate, test, and recover production RawMongo systems.",
    "order": 120,
    "publicationPhase": 4
  },
  {
    "key": "cookbook",
    "id": "rawmongo-book-cookbook",
    "label": "Book XIII — Cookbook",
    "shortLabel": "Cookbook",
    "icon": "tabler-chef-hat",
    "description": "Solve concrete RawMongo tasks through topology-aware, production-conscious recipes.",
    "order": 130,
    "publicationPhase": 4
  },
  {
    "key": "applications",
    "id": "rawmongo-book-applications",
    "label": "Book XIV — Complete Applications",
    "shortLabel": "Complete Applications",
    "icon": "tabler-apps",
    "description": "Study complete application architectures rather than isolated method calls.",
    "order": 140,
    "publicationPhase": 4
  },
  {
    "key": "internals",
    "id": "rawmongo-book-internals",
    "label": "Book XV — Internal Architecture",
    "shortLabel": "Internal Architecture",
    "icon": "tabler-hierarchy-3",
    "description": "Understand implementation architecture while preserving the public/internal boundary.",
    "order": 150,
    "publicationPhase": 5
  },
  {
    "key": "reference",
    "id": "rawmongo-book-reference",
    "label": "Book XVI — Generated Reference",
    "shortLabel": "Generated Reference",
    "icon": "tabler-braces",
    "description": "Browse source-derived imports, APIs, commands, configuration, events, metrics, errors, and compatibility.",
    "order": 160,
    "publicationPhase": 5
  }
]);
export const RAWMONGO_DOCS_GROUPS = deepFreeze([
  {
    "key": "start",
    "book": "start",
    "id": "rawmongo-group-start",
    "label": "Start Here",
    "root": "",
    "icon": "tabler-rocket",
    "description": "Orientation, installation, first CRUD, topology, profiles, and next steps.",
    "order": 10,
    "layer": "overview",
    "pageType": "tutorial",
    "audience": [
      "application-developer",
      "architect"
    ],
    "sourceRefs": [
      "index.js",
      "integrations/RawMongoServiceProvider.js",
      "config/database.js",
      "config/rawmongo.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 1
  },
  {
    "key": "article-platform",
    "book": "tutorial",
    "id": "rawmongo-group-article-platform",
    "label": "Progressive Tutorial — Article Platform",
    "root": "learn/article-platform",
    "icon": "tabler-school",
    "description": "A coherent application tutorial from connection setup through replica-set deployment.",
    "order": 10,
    "layer": "application",
    "pageType": "tutorial",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "driver/mongo_client.js",
      "driver/collection.js",
      "orm/model.js",
      "orm/builder.js",
      "migration/schema.js",
      "migration/migrator.js",
      "orm/unit-of-work.js",
      "observability/health.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "core-concepts",
    "book": "concepts",
    "id": "rawmongo-group-core-concepts",
    "label": "Core Concepts",
    "root": "concepts",
    "icon": "tabler-brain",
    "description": "The seven-layer mental model, ownership, delivery, consistency, and compatibility.",
    "order": 10,
    "layer": "overview",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect",
      "operator"
    ],
    "sourceRefs": [
      "index.js",
      "public/core.js",
      "public/driver.js",
      "public/orm.js",
      "public/enterprise.js",
      "studio/index.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 1
  },
  {
    "key": "bson",
    "book": "bson",
    "id": "rawmongo-group-bson",
    "label": "BSON for RawMongo Developers",
    "root": "bson",
    "icon": "tabler-binary",
    "description": "BSON types, limits, ownership, segmented transport, and security budgets.",
    "order": 10,
    "layer": "bson",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "driver-developer"
    ],
    "sourceRefs": [
      "runtime/bson-runtime.js",
      "core/protocol.js",
      "core/resource-budget.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 1
  },
  {
    "key": "mongo",
    "book": "driver",
    "id": "rawmongo-group-mongo",
    "label": "Mongo",
    "root": "mongo",
    "icon": "tabler-leaf",
    "description": "Application facade, named connections, databases, collections, and ownership.",
    "order": 10,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/mongo.js",
      "orm/connection-manager.js",
      "public/orm.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "mongo-client",
    "book": "driver",
    "id": "rawmongo-group-mongo-client",
    "label": "MongoClient",
    "root": "mongo-client",
    "icon": "tabler-plug-connected",
    "description": "Client construction, readiness, sessions, observability, rotation, and disposal.",
    "order": 20,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "driver/mongo_client.js",
      "driver/client.js",
      "public/driver.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "connection",
    "book": "driver",
    "id": "rawmongo-group-connection",
    "label": "URI & Connection Configuration",
    "root": "connection",
    "icon": "tabler-link",
    "description": "URI parsing, hosts, credentials, replica sets, load balancing, and redaction.",
    "order": 30,
    "layer": "driver",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "core/uri.js",
      "config/database.js",
      "config/rawmongo.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "db",
    "book": "driver",
    "id": "rawmongo-group-db",
    "label": "Db",
    "root": "db",
    "icon": "tabler-database-cog",
    "description": "Database handles, commands, collections, concerns, watches, and Admin access.",
    "order": 40,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "driver/db.js",
      "public/driver.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "collection",
    "book": "driver",
    "id": "rawmongo-group-collection",
    "label": "Collection",
    "root": "collection",
    "icon": "tabler-database",
    "description": "CRUD, aggregation, bulk writes, indexes, validation, watches, and write results.",
    "order": 50,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "driver/collection.js",
      "results/write_result.js",
      "operations/options.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "query-documents",
    "book": "driver",
    "id": "rawmongo-group-query-documents",
    "label": "Query Documents & Updates",
    "root": "collection/queries",
    "icon": "tabler-filter-code",
    "description": "Filters, operators, projection, updates, upserts, fingerprints, and redaction.",
    "order": 60,
    "layer": "driver",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "driver/collection.js",
      "utils/document.js",
      "utils/canonical.js",
      "utils/redact.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "cursor",
    "book": "driver",
    "id": "rawmongo-group-cursor",
    "label": "Cursor",
    "root": "cursor",
    "icon": "tabler-pointer",
    "description": "Async iteration, batching, byte budgets, cancellation, streams, and pagination.",
    "order": 70,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "driver/cursor.js",
      "core/deadline.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "aggregation-bulk",
    "book": "driver",
    "id": "rawmongo-group-aggregation-bulk",
    "label": "Aggregation & Bulk Execution",
    "root": "collection/aggregation",
    "icon": "tabler-arrows-split-2",
    "description": "Pipelines, batch planning, ordered execution, partial results, and recovery.",
    "order": 80,
    "layer": "driver",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "operations/bulk.js",
      "driver/collection.js",
      "driver/cursor.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "admin",
    "book": "driver",
    "id": "rawmongo-group-admin",
    "label": "Admin",
    "root": "admin",
    "icon": "tabler-user-shield",
    "description": "Administrative diagnostics, server status, roles, topology commands, and safety.",
    "order": 90,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "operator",
      "application-developer"
    ],
    "sourceRefs": [
      "driver/admin.js",
      "public/driver.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "driver-auth",
    "book": "driver",
    "id": "rawmongo-group-driver-auth",
    "label": "Driver Authentication",
    "root": "auth",
    "icon": "tabler-shield-lock",
    "description": "SCRAM, X.509, PLAIN, mechanism selection, credentials, rotation, and failures.",
    "order": 100,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "operator",
      "application-developer"
    ],
    "sourceRefs": [
      "core/auth.js",
      "core/uri.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "tls",
    "book": "driver",
    "id": "rawmongo-group-tls",
    "label": "TLS & Connection Security",
    "root": "auth/tls",
    "icon": "tabler-lock",
    "description": "TLS material, verification, context rotation, secrets, and production policy.",
    "order": 110,
    "layer": "driver",
    "pageType": "concept",
    "audience": [
      "operator"
    ],
    "sourceRefs": [
      "core/tls-policy.js",
      "core/uri.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "session",
    "book": "driver",
    "id": "rawmongo-group-session",
    "label": "Session",
    "root": "session",
    "icon": "tabler-arrows-exchange",
    "description": "Explicit and implicit sessions, causal consistency, pooling, pinning, and cleanup.",
    "order": 120,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "driver/session.js",
      "core/session-pool.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "transactions",
    "book": "driver",
    "id": "rawmongo-group-transactions",
    "label": "Transactions",
    "root": "session/transactions",
    "icon": "tabler-database-share",
    "description": "Transactions, concerns, retries, commit ambiguity, post-commit work, and cleanup.",
    "order": 130,
    "layer": "driver",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect"
    ],
    "sourceRefs": [
      "driver/session.js",
      "operations/executor.js",
      "operations/post-ack.js"
    ],
    "topology": [
      "replica-set",
      "sharded"
    ],
    "capabilities": [
      "transactions"
    ],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "change-stream",
    "book": "driver",
    "id": "rawmongo-group-change-stream",
    "label": "Change Stream",
    "root": "change-stream",
    "icon": "tabler-broadcast",
    "description": "Resumable collection, database, and client watches with checkpoints and recovery.",
    "order": 140,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "driver/change_stream.js"
    ],
    "topology": [
      "replica-set",
      "sharded"
    ],
    "capabilities": [
      "change-streams"
    ],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "gridfs",
    "book": "driver",
    "id": "rawmongo-group-gridfs",
    "label": "GridFS",
    "root": "gridfs",
    "icon": "tabler-files",
    "description": "Streaming file storage, chunking, metadata, concurrency, recovery, metrics, and events.",
    "order": 150,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "gridfs/bucket.js",
      "public/gridfs.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "pool",
    "book": "driver",
    "id": "rawmongo-group-pool",
    "label": "Pool",
    "root": "pool",
    "icon": "tabler-stack-2",
    "description": "Connection checkout, bounded waiters, generations, clearing, health, and shutdown.",
    "order": 160,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "operator",
      "driver-developer"
    ],
    "sourceRefs": [
      "core/pool.js",
      "core/wait-queue.js",
      "core/resource-budget.js",
      "core/state-machine.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "protocol",
    "book": "driver",
    "id": "rawmongo-group-protocol",
    "label": "Protocol",
    "root": "protocol",
    "icon": "tabler-binary-tree-2",
    "description": "MongoDB OP_MSG framing, sections, checksums, fragmented input, limits, and segmented output.",
    "order": 170,
    "layer": "driver",
    "pageType": "module",
    "audience": [
      "driver-developer",
      "maintainer"
    ],
    "sourceRefs": [
      "core/protocol.js",
      "core/crc32c.js",
      "runtime/bson-runtime.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "advanced",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "reliability",
    "book": "reliability",
    "id": "rawmongo-group-reliability",
    "label": "Operation Runtime & Reliability",
    "root": "reliability",
    "icon": "tabler-shield-check",
    "description": "Operation context, phases, budgets, delivery, retry, redaction, and recovery.",
    "order": 10,
    "layer": "operation-runtime",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect",
      "operator"
    ],
    "sourceRefs": [
      "core/operation-context.js",
      "core/command-descriptor.js",
      "core/operation-state.js",
      "operations/executor.js",
      "operations/post-ack.js",
      "operations/destructive-intent.js",
      "operation/delivery.js",
      "retry.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "model",
    "book": "orm",
    "id": "rawmongo-group-model",
    "label": "Model",
    "root": "model",
    "icon": "tabler-cube",
    "description": "Definitions, hydration, persistence, identity, concurrency, lifecycle, serialization, and testing.",
    "order": 10,
    "layer": "orm",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/model.js",
      "orm/model-definition.js",
      "orm/identity-planner.js",
      "public/orm.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "attributes",
    "book": "orm",
    "id": "rawmongo-group-attributes",
    "label": "Attributes & Mass Assignment",
    "root": "model/attributes",
    "icon": "tabler-list-details",
    "description": "Defaults, fillable and guarded fields, nested paths, setters, immutability, and assignment errors.",
    "order": 20,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/model.js",
      "orm/model-definition.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "casts-protection",
    "book": "orm",
    "id": "rawmongo-group-casts-protection",
    "label": "Casts & Field Protection",
    "root": "model/casts",
    "icon": "tabler-lock-square-rounded",
    "description": "Built-in and custom casts, protected fields, blind indexes, rotation, and query limitations.",
    "order": 30,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "security-engineer"
    ],
    "sourceRefs": [
      "orm/model.js",
      "orm/field-protection.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "builder",
    "book": "orm",
    "id": "rawmongo-group-builder",
    "label": "QueryBuilder",
    "root": "builder",
    "icon": "tabler-filter-code",
    "description": "Fluent filters, projection, pagination, streaming, explain, budgets, indexes, and caching.",
    "order": 40,
    "layer": "orm",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/builder.js",
      "orm/query-ast.js",
      "public/orm.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "query-ast",
    "book": "orm",
    "id": "rawmongo-group-query-ast",
    "label": "Query AST & Specifications",
    "root": "builder/ast",
    "icon": "tabler-binary-tree",
    "description": "Structural security predicates, query compilation, fingerprints, and reusable specifications.",
    "order": 50,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect"
    ],
    "sourceRefs": [
      "orm/query-ast.js",
      "orm/builder.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "scopes-macros",
    "book": "orm",
    "id": "rawmongo-group-scopes-macros",
    "label": "Scopes & Macros",
    "root": "builder/scopes",
    "icon": "tabler-adjustments",
    "description": "Local, global, tenant, and soft-delete scopes plus macros and extension freezing.",
    "order": 60,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/builder.js",
      "extensions/registry.js",
      "orm/tenancy.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "write-plans",
    "book": "orm",
    "id": "rawmongo-group-write-plans",
    "label": "Write Plans",
    "root": "model/write-plans",
    "icon": "tabler-edit",
    "description": "Atomic mutation plans, conflict detection, upserts, expected matches, and inspection.",
    "order": 70,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/write-plan.js",
      "orm/model.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "relations",
    "book": "orm",
    "id": "rawmongo-group-relations",
    "label": "Relations",
    "root": "relations",
    "icon": "tabler-hierarchy-2",
    "description": "Relation definitions, eager loading, batching, N+1 diagnostics, indexes, and tenant safety.",
    "order": 80,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/relations.js",
      "orm/relation-batch.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "validator",
    "book": "orm",
    "id": "rawmongo-group-validator",
    "label": "Validator",
    "root": "validator",
    "icon": "tabler-checkup-list",
    "description": "Native model validation, strategies, errors, adapters, async rules, bulk behavior, and tests.",
    "order": 90,
    "layer": "orm",
    "pageType": "module",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/validator.js",
      "orm/validation-strategy.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "repositories",
    "book": "orm",
    "id": "rawmongo-group-repositories",
    "label": "Repositories",
    "root": "repositories",
    "icon": "tabler-books",
    "description": "Repository boundaries, tenancy, specifications, transactions, and testing.",
    "order": 100,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect"
    ],
    "sourceRefs": [
      "orm/repository.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "factories",
    "book": "orm",
    "id": "rawmongo-group-factories",
    "label": "Factories",
    "root": "factories",
    "icon": "tabler-flask",
    "description": "Factories, states, sequences, relations, deterministic data, Faker, and testing.",
    "order": 110,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "test-engineer"
    ],
    "sourceRefs": [
      "orm/factory.js",
      "studio/factories/FakerRawMongoBridge.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "query-cache",
    "book": "orm",
    "id": "rawmongo-group-query-cache",
    "label": "Query Cache",
    "root": "cache",
    "icon": "tabler-bolt",
    "description": "Fingerprints, TTL, negative cache, tags, transaction-aware invalidation, diagnostics, and tests.",
    "order": 120,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "orm/cache.js",
      "studio/cache/QueryCacheDiagnostics.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "tenancy",
    "book": "orm",
    "id": "rawmongo-group-tenancy",
    "label": "Tenancy",
    "root": "tenancy",
    "icon": "tabler-building-community",
    "description": "Tenant context, scoped models and queries, identity safety, bypass capabilities, and tests.",
    "order": 130,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect"
    ],
    "sourceRefs": [
      "orm/tenancy.js",
      "orm/identity-planner.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "connections-types",
    "book": "orm",
    "id": "rawmongo-group-connections-types",
    "label": "Connections & Types",
    "root": "connections",
    "icon": "tabler-route",
    "description": "Named connection management, request selection, ownership, and generated model types.",
    "order": 140,
    "layer": "orm",
    "pageType": "concept",
    "audience": [
      "application-developer"
    ],
    "sourceRefs": [
      "orm/connection-manager.js",
      "orm/type-generator.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "enterprise",
    "book": "enterprise",
    "id": "rawmongo-group-enterprise",
    "label": "Enterprise Persistence",
    "root": "enterprise",
    "icon": "tabler-building-bank",
    "description": "Unit of Work, identity maps, domain events, outbox, audit, transaction boundaries, and recovery.",
    "order": 10,
    "layer": "enterprise",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect",
      "operator"
    ],
    "sourceRefs": [
      "orm/unit-of-work.js",
      "orm/audit-chain.js",
      "operations/post-ack.js",
      "database/migrations/20260804000000_upgrade_rawmongo_enterprise_control_plane.js"
    ],
    "topology": [
      "replica-set",
      "sharded"
    ],
    "capabilities": [
      "transactions"
    ],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "schema-terminology",
    "book": "schema",
    "id": "rawmongo-group-schema-terminology",
    "label": "Schema Terminology",
    "root": "schema/terminology",
    "icon": "tabler-language",
    "description": "Disambiguate model schema, collection validators, and desired-state schema.",
    "order": 10,
    "layer": "schema",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "schema/index.js",
      "migration/schema.js",
      "orm/model-definition.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "schema",
    "book": "schema",
    "id": "rawmongo-group-schema",
    "label": "Schema & Blueprint",
    "root": "schema",
    "icon": "tabler-schema",
    "description": "Collections, indexes, validators, options, inspection, diff, synchronization, and destructive changes.",
    "order": 20,
    "layer": "schema",
    "pageType": "module",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "migration/schema.js",
      "schema/index.js",
      "schema/SchemaSynchronizer.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "schema-definitions",
    "book": "schema",
    "id": "rawmongo-group-schema-definitions",
    "label": "Schema Definitions",
    "root": "schema/definitions",
    "icon": "tabler-file-description",
    "description": "Definition contracts, discovery, path safety, synchronization, and validation.",
    "order": 30,
    "layer": "schema",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "schema/SchemaLoader.js",
      "schema/SchemaSynchronizer.js",
      "studio/contracts/DataSchemaDefinition.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "migrator",
    "book": "schema",
    "id": "rawmongo-group-migrator",
    "label": "Migrator",
    "root": "migrator",
    "icon": "tabler-database-export",
    "description": "Discovery, execution, rollback, checksums, journals, leases, fencing, generation, and recovery.",
    "order": 40,
    "layer": "schema",
    "pageType": "module",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "migration/migrator.js",
      "generation/MigrationGenerator.js",
      "generation/SchemaGenerator.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "schema-evolution",
    "book": "schema",
    "id": "rawmongo-group-schema-evolution",
    "label": "Production Schema Evolution",
    "root": "schema/evolution",
    "icon": "tabler-route-alt-left",
    "description": "Signed manifests, compatibility barriers, online phases, durable backfills, and deployment validation.",
    "order": 50,
    "layer": "schema",
    "pageType": "migration",
    "audience": [
      "architect",
      "operator"
    ],
    "sourceRefs": [
      "migration/schema-manifest.js",
      "migration/deployment-barrier.js",
      "migration/online-migration.js",
      "migration/backfill-job.js"
    ],
    "topology": [
      "replica-set",
      "sharded"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 3
  },
  {
    "key": "studio-intro",
    "book": "studio",
    "id": "rawmongo-group-studio-intro",
    "label": "Data Studio — Introduction",
    "root": "data-studio",
    "icon": "tabler-tools",
    "description": "Control-plane boundaries, manager, registry, modes, profiles, and limits.",
    "order": 10,
    "layer": "studio",
    "pageType": "module",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "studio/DataStudioManager.js",
      "studio/index.js",
      "studio/registry/DataDefinitionRegistry.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-definitions",
    "book": "studio",
    "id": "rawmongo-group-studio-definitions",
    "label": "Definitions & Contracts",
    "root": "data-studio/definitions",
    "icon": "tabler-file-description",
    "description": "Data definitions and typed contracts for models, schemas, relations, factories, seeds, queries, projections, observers, backfills, and stories.",
    "order": 20,
    "layer": "studio",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "architect"
    ],
    "sourceRefs": [
      "studio/contracts"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-compilation",
    "book": "studio",
    "id": "rawmongo-group-studio-compilation",
    "label": "Compilation & Manifests",
    "root": "data-studio/compilation",
    "icon": "tabler-settings-code",
    "description": "Contract compilers, manifests, validation, fingerprints, and diffing.",
    "order": 30,
    "layer": "studio",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "studio/compiler",
      "studio/manifest"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-analysis",
    "book": "studio",
    "id": "rawmongo-group-studio-analysis",
    "label": "Analysis",
    "root": "data-studio/analysis",
    "icon": "tabler-chart-dots",
    "description": "Dependency, relation, index, parity, drift, query-plan, seed-safety, and runtime analysis.",
    "order": 40,
    "layer": "studio",
    "pageType": "concept",
    "audience": [
      "architect",
      "operator"
    ],
    "sourceRefs": [
      "studio/analysis",
      "studio/queries"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-design",
    "book": "studio",
    "id": "rawmongo-group-studio-design",
    "label": "Design & Development Workflows",
    "root": "data-studio/design",
    "icon": "tabler-pencil",
    "description": "Contracts, plans, factories, seed journals, stories, scenarios, snapshots, and generators.",
    "order": 50,
    "layer": "studio",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "test-engineer"
    ],
    "sourceRefs": [
      "studio/models",
      "studio/schemas",
      "studio/factories",
      "studio/seeding",
      "studio/testing",
      "studio/generation"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-operations",
    "book": "studio",
    "id": "rawmongo-group-studio-operations",
    "label": "Operations Workflows",
    "root": "data-studio/operations",
    "icon": "tabler-activity-heartbeat",
    "description": "Migration safety, backfills, verification, cache, outbox, events, and schema guards.",
    "order": 60,
    "layer": "studio",
    "pageType": "operation",
    "audience": [
      "operator"
    ],
    "sourceRefs": [
      "studio/migrations",
      "studio/cache",
      "studio/events",
      "studio/schemas"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-server",
    "book": "studio",
    "id": "rawmongo-group-studio-server",
    "label": "Local Studio Server",
    "root": "data-studio/server",
    "icon": "tabler-device-desktop",
    "description": "Local binding, token authentication, security headers, mutation authorization, endpoints, and shutdown.",
    "order": 70,
    "layer": "studio",
    "pageType": "operation",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "studio/preview/DataStudioServer.js",
      "studio/preview/DataStudioViewModel.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "studio-cli",
    "book": "studio",
    "id": "rawmongo-group-studio-cli",
    "label": "Data Studio CLI",
    "root": "data-studio/cli",
    "icon": "tabler-terminal-2",
    "description": "Command families, exact descriptor-derived signatures, apply policy, and safety reasons.",
    "order": 80,
    "layer": "studio",
    "pageType": "reference",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "studio/console/DataStudioCommands.js",
      "studio/console/index.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "integrations",
    "book": "integrations",
    "id": "rawmongo-group-integrations",
    "label": "RawNode Framework Integration",
    "root": "integrations",
    "icon": "tabler-plug-connected",
    "description": "Service provider, configuration, helpers, contexts, primitive integrations, lifecycle, and application testing.",
    "order": 10,
    "layer": "integration",
    "pageType": "concept",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "integrations/RawMongoServiceProvider.js",
      "config/database.js",
      "config/rawmongo.js",
      "context.js",
      "public/integrations.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 2
  },
  {
    "key": "production-profiles",
    "book": "production",
    "id": "rawmongo-group-production-profiles",
    "label": "Profiles",
    "root": "production/profiles",
    "icon": "tabler-adjustments-horizontal",
    "description": "compat, enterprise, production, and strict profiles plus comparison and migration.",
    "order": 10,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator",
      "architect"
    ],
    "sourceRefs": [
      "config/profiles.js",
      "config/rawmongo.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "production-topology",
    "book": "production",
    "id": "rawmongo-group-production-topology",
    "label": "Topology & Consistency",
    "root": "production/topology",
    "icon": "tabler-topology-star-3",
    "description": "Standalone, replica set, sharded, load-balanced, concerns, retries, transactions, and change streams.",
    "order": 20,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator",
      "architect"
    ],
    "sourceRefs": [
      "topology",
      "core/uri.js",
      "driver/session.js",
      "driver/change_stream.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "production-capacity",
    "book": "production",
    "id": "rawmongo-group-production-capacity",
    "label": "Capacity & Reliability",
    "root": "production/capacity",
    "icon": "tabler-gauge",
    "description": "Pool, waiters, memory, frames, backpressure, cursors, GridFS, timeouts, cancellation, retries, and unknown outcomes.",
    "order": 30,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator"
    ],
    "sourceRefs": [
      "core/pool.js",
      "core/resource-budget.js",
      "core/wait-queue.js",
      "driver/cursor.js",
      "gridfs/bucket.js",
      "retry.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "production-security",
    "book": "production",
    "id": "rawmongo-group-production-security",
    "label": "Security",
    "root": "production/security",
    "icon": "tabler-shield-lock",
    "description": "Credentials, mechanisms, TLS, rotation, redaction, field protection, tenancy, destructive intent, Studio, and audit.",
    "order": 40,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator",
      "security-engineer"
    ],
    "sourceRefs": [
      "core/auth.js",
      "core/tls-policy.js",
      "utils/redact.js",
      "orm/field-protection.js",
      "orm/tenancy.js",
      "operations/destructive-intent.js",
      "orm/audit-chain.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "production-observability",
    "book": "production",
    "id": "rawmongo-group-production-observability",
    "label": "Observability",
    "root": "production/observability",
    "icon": "tabler-activity-heartbeat",
    "description": "Metrics, cardinality, Prometheus, tracing, flight recording, events, health, and dashboards.",
    "order": 50,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator"
    ],
    "sourceRefs": [
      "observability/metrics.js",
      "observability/tracing.js",
      "observability/flight-recorder.js",
      "observability/health.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "production-lifecycle",
    "book": "production",
    "id": "rawmongo-group-production-lifecycle",
    "label": "Lifecycle & Deployment",
    "root": "production/lifecycle",
    "icon": "tabler-rocket",
    "description": "Startup, readiness, shutdown, draining, schema gates, migrations, upgrades, release validation, types, packages, and benchmarks.",
    "order": 60,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator",
      "maintainer"
    ],
    "sourceRefs": [
      "integrations/RawMongoServiceProvider.js",
      "migration/deployment-barrier.js",
      "tools/validate-release.js",
      "tools/check-compatibility.js",
      "tools/check-zero-deps.js",
      "tools/check-types.js",
      "tools/check-exports.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "production-failure",
    "book": "production",
    "id": "rawmongo-group-production-failure",
    "label": "Failure Injection & Recovery",
    "root": "production/failure-recovery",
    "icon": "tabler-alert-triangle",
    "description": "Network, topology, pool, transaction, stream, cursor, GridFS, migration, backfill, cache, audit, outbox, and tenant recovery.",
    "order": 70,
    "layer": "operations",
    "pageType": "operation",
    "audience": [
      "operator",
      "test-engineer"
    ],
    "sourceRefs": [
      "testing/index.js",
      "operation/delivery.js",
      "operations/executor.js",
      "migration/backfill-job.js",
      "migration/migrator.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-connections",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-connections",
    "label": "Connection Recipes",
    "root": "cookbook/connections",
    "icon": "tabler-link",
    "description": "Connection, topology, TLS, rotation, and health recipes.",
    "order": 10,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "core/uri.js",
      "driver/mongo_client.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-driver",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-driver",
    "label": "Driver CRUD Recipes",
    "root": "cookbook/driver",
    "icon": "tabler-database",
    "description": "Direct CRUD, cursor, aggregation, and bulk-write recipes.",
    "order": 20,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "driver/collection.js",
      "driver/cursor.js",
      "operations/bulk.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-orm",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-orm",
    "label": "ORM Recipes",
    "root": "cookbook/orm",
    "icon": "tabler-cube",
    "description": "Model, casts, assignment, concurrency, scopes, write plans, protection, and types.",
    "order": 30,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "orm/model.js",
      "orm/builder.js",
      "orm/write-plan.js",
      "orm/field-protection.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-relations",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-relations",
    "label": "Relation Recipes",
    "root": "cookbook/relations",
    "icon": "tabler-hierarchy-2",
    "description": "Relation definitions, eager loading, batching, N+1, and indexes.",
    "order": 40,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "orm/relations.js",
      "orm/relation-batch.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-validation",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-validation",
    "label": "Validation & Repository Recipes",
    "root": "cookbook/validation-repositories",
    "icon": "tabler-checkup-list",
    "description": "Native and external validation, repositories, tenancy, and specifications.",
    "order": 50,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "orm/validator.js",
      "orm/repository.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-cache",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-cache",
    "label": "Cache Recipes",
    "root": "cookbook/cache",
    "icon": "tabler-bolt",
    "description": "Query caching, tags, invalidation, failures, and diagnostics.",
    "order": 60,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "orm/cache.js",
      "studio/cache/QueryCacheDiagnostics.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-enterprise",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-enterprise",
    "label": "Transaction & Enterprise Recipes",
    "root": "cookbook/enterprise",
    "icon": "tabler-building-bank",
    "description": "Transactions, Unit of Work, outbox, audit, and commit ambiguity.",
    "order": 70,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "driver/session.js",
      "orm/unit-of-work.js",
      "orm/audit-chain.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-schema",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-schema",
    "label": "Schema & Migration Recipes",
    "root": "cookbook/schema-migrations",
    "icon": "tabler-schema",
    "description": "Collections, indexes, validators, migrations, online evolution, backfills, and barriers.",
    "order": 80,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "migration/schema.js",
      "migration/migrator.js",
      "migration/online-migration.js",
      "migration/backfill-job.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-streams",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-streams",
    "label": "Change Stream & GridFS Recipes",
    "root": "cookbook/streams-files",
    "icon": "tabler-broadcast",
    "description": "Resumable streams, checkpoints, file transfers, and interrupted upload recovery.",
    "order": 90,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "driver/change_stream.js",
      "gridfs/bucket.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-studio",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-studio",
    "label": "Data Studio Recipes",
    "root": "cookbook/data-studio",
    "icon": "tabler-tools",
    "description": "Contracts, manifests, analysis, factories, seeds, stories, snapshots, and the local server.",
    "order": 100,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "studio"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "cookbook-production",
    "book": "cookbook",
    "id": "rawmongo-group-cookbook-production",
    "label": "Production Recipes",
    "root": "cookbook/production",
    "icon": "tabler-building-factory-2",
    "description": "Sizing, deadlines, metrics, health, shutdown, release validation, and failure injection.",
    "order": 110,
    "layer": "cookbook",
    "pageType": "how-to",
    "audience": [
      "application-developer",
      "operator"
    ],
    "sourceRefs": [
      "config/rawmongo.js",
      "observability",
      "tools"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "cookbook",
    "publicationPhase": 4
  },
  {
    "key": "applications",
    "book": "applications",
    "id": "rawmongo-group-applications",
    "label": "Complete Applications",
    "root": "applications",
    "icon": "tabler-apps",
    "description": "Three complete applications spanning beginner CRUD, multi-tenancy, and enterprise operations.",
    "order": 10,
    "layer": "application",
    "pageType": "tutorial",
    "audience": [
      "application-developer",
      "architect",
      "operator"
    ],
    "sourceRefs": [
      "driver",
      "orm",
      "migration",
      "studio",
      "integrations"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "stable",
    "pillar": "handbook",
    "publicationPhase": 4
  },
  {
    "key": "internals",
    "book": "internals",
    "id": "rawmongo-group-internals",
    "label": "Internal Architecture",
    "root": "internals",
    "icon": "tabler-hierarchy-3",
    "description": "Implementation architecture, extension boundaries, observability, compatibility, and release tooling.",
    "order": 10,
    "layer": "internal",
    "pageType": "internal",
    "audience": [
      "maintainer",
      "contributor"
    ],
    "sourceRefs": [
      "core",
      "driver",
      "orm",
      "migration",
      "studio",
      "operations",
      "observability",
      "tools"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "internal",
    "pillar": "internals",
    "publicationPhase": 5
  },
  {
    "key": "reference",
    "book": "reference",
    "id": "rawmongo-group-reference",
    "label": "Generated Reference",
    "root": "reference",
    "icon": "tabler-braces",
    "description": "Source-derived imports, exports, APIs, configuration, commands, events, metrics, errors, topology, and glossary.",
    "order": 10,
    "layer": "reference",
    "pageType": "reference",
    "audience": [
      "application-developer",
      "operator",
      "maintainer"
    ],
    "sourceRefs": [
      "public",
      "config",
      "cli",
      "observability",
      "errors.js",
      "compat/manifest.js"
    ],
    "topology": [
      "standalone",
      "replica-set",
      "sharded",
      "load-balanced"
    ],
    "capabilities": [],
    "status": "generated",
    "pillar": "reference",
    "publicationPhase": 5
  }
]);

// Compatibility exports retained for the existing config/docs/index.js registry.
export const RAWMONGO_GROUPS = deepFreeze([
  {
    "id": "rawmongo-core-driver",
    "key": "core-driver",
    "label": "Core Driver",
    "description": "Connection, database, collection, cursor, pooling, and wire-protocol primitives."
  },
  {
    "id": "rawmongo-data-modeling",
    "key": "data-modeling",
    "label": "Data Modeling & ORM",
    "description": "Models, builders, schemas, validation, tenancy, and application data behavior."
  },
  {
    "id": "rawmongo-advanced",
    "key": "advanced",
    "label": "Advanced & Operations",
    "description": "Administration, authentication, sessions, streams, files, and migrations."
  }
]);
export const RAWMONGO_SUBMODULES = deepFreeze([
  {
    "id": "rawmongo-admin",
    "slug": "admin",
    "label": "Admin",
    "group": "advanced",
    "icon": "tabler-user-shield",
    "description": "Admin documentation hub and source-verified capability map.",
    "keywords": [
      "admin",
      "admin",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/admin.js",
      "public/driver.js"
    ],
    "pageId": "rawmongo-admin",
    "public": true
  },
  {
    "id": "rawmongo-auth",
    "slug": "auth",
    "label": "Driver Authentication",
    "group": "advanced",
    "icon": "tabler-shield-lock",
    "description": "Driver Authentication documentation hub and source-verified capability map.",
    "keywords": [
      "auth",
      "driver authentication",
      "rawmongo"
    ],
    "sourceRefs": [
      "core/auth.js",
      "core/uri.js"
    ],
    "pageId": "rawmongo-auth",
    "public": true
  },
  {
    "id": "rawmongo-builder",
    "slug": "builder",
    "label": "Builder",
    "group": "data-modeling",
    "icon": "tabler-filter-code",
    "description": "Builder documentation hub and source-verified capability map.",
    "keywords": [
      "builder",
      "builder",
      "rawmongo"
    ],
    "sourceRefs": [
      "orm/builder.js",
      "orm/query-ast.js",
      "public/orm.js"
    ],
    "pageId": "rawmongo-builder",
    "public": true
  },
  {
    "id": "rawmongo-change-stream",
    "slug": "change-stream",
    "label": "Change Stream",
    "group": "advanced",
    "icon": "tabler-broadcast",
    "description": "Change Stream documentation hub and source-verified capability map.",
    "keywords": [
      "change-stream",
      "change stream",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/change_stream.js"
    ],
    "pageId": "rawmongo-change-stream",
    "public": true
  },
  {
    "id": "rawmongo-collection",
    "slug": "collection",
    "label": "Collection",
    "group": "core-driver",
    "icon": "tabler-database",
    "description": "Collection documentation hub and source-verified capability map.",
    "keywords": [
      "collection",
      "collection",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/collection.js"
    ],
    "pageId": "rawmongo-collection",
    "public": true
  },
  {
    "id": "rawmongo-cursor",
    "slug": "cursor",
    "label": "Cursor",
    "group": "core-driver",
    "icon": "tabler-pointer",
    "description": "Cursor documentation hub and source-verified capability map.",
    "keywords": [
      "cursor",
      "cursor",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/cursor.js"
    ],
    "pageId": "rawmongo-cursor",
    "public": true
  },
  {
    "id": "rawmongo-db",
    "slug": "db",
    "label": "Db",
    "group": "core-driver",
    "icon": "tabler-database-cog",
    "description": "Db documentation hub and source-verified capability map.",
    "keywords": [
      "db",
      "db",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/db.js"
    ],
    "pageId": "rawmongo-db",
    "public": true
  },
  {
    "id": "rawmongo-gridfs",
    "slug": "gridfs",
    "label": "GridFS",
    "group": "advanced",
    "icon": "tabler-files",
    "description": "GridFS documentation hub and source-verified capability map.",
    "keywords": [
      "gridfs",
      "gridfs",
      "rawmongo"
    ],
    "sourceRefs": [
      "gridfs/bucket.js",
      "public/gridfs.js"
    ],
    "pageId": "rawmongo-gridfs",
    "public": true
  },
  {
    "id": "rawmongo-migrator",
    "slug": "migrator",
    "label": "Migrator",
    "group": "advanced",
    "icon": "tabler-database-export",
    "description": "Migrator documentation hub and source-verified capability map.",
    "keywords": [
      "migrator",
      "migrator",
      "rawmongo"
    ],
    "sourceRefs": [
      "migration/migrator.js",
      "public/migrations.js"
    ],
    "pageId": "rawmongo-migrator",
    "public": true
  },
  {
    "id": "rawmongo-model",
    "slug": "model",
    "label": "Model",
    "group": "data-modeling",
    "icon": "tabler-cube",
    "description": "Model documentation hub and source-verified capability map.",
    "keywords": [
      "model",
      "model",
      "rawmongo"
    ],
    "sourceRefs": [
      "orm/model.js",
      "orm/model-definition.js",
      "public/orm.js"
    ],
    "pageId": "rawmongo-model",
    "public": true
  },
  {
    "id": "rawmongo-mongo",
    "slug": "mongo",
    "label": "Mongo",
    "group": "core-driver",
    "icon": "tabler-leaf",
    "description": "Mongo documentation hub and source-verified capability map.",
    "keywords": [
      "mongo",
      "mongo",
      "rawmongo"
    ],
    "sourceRefs": [
      "orm/mongo.js",
      "orm/connection-manager.js"
    ],
    "pageId": "rawmongo-mongo",
    "public": true
  },
  {
    "id": "rawmongo-mongo-client",
    "slug": "mongo-client",
    "label": "MongoClient",
    "group": "core-driver",
    "icon": "tabler-plug-connected",
    "description": "MongoClient documentation hub and source-verified capability map.",
    "keywords": [
      "mongo-client",
      "mongoclient",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/mongo_client.js",
      "public/driver.js"
    ],
    "pageId": "rawmongo-mongo-client",
    "public": true
  },
  {
    "id": "rawmongo-pool",
    "slug": "pool",
    "label": "Pool",
    "group": "core-driver",
    "icon": "tabler-stack-2",
    "description": "Pool documentation hub and source-verified capability map.",
    "keywords": [
      "pool",
      "pool",
      "rawmongo"
    ],
    "sourceRefs": [
      "core/pool.js",
      "core/wait-queue.js"
    ],
    "pageId": "rawmongo-pool",
    "public": true
  },
  {
    "id": "rawmongo-protocol",
    "slug": "protocol",
    "label": "Protocol",
    "group": "core-driver",
    "icon": "tabler-binary",
    "description": "Protocol documentation hub and source-verified capability map.",
    "keywords": [
      "protocol",
      "protocol",
      "rawmongo"
    ],
    "sourceRefs": [
      "core/protocol.js",
      "core/crc32c.js"
    ],
    "pageId": "rawmongo-protocol",
    "public": true
  },
  {
    "id": "rawmongo-schema",
    "slug": "schema",
    "label": "Schema",
    "group": "data-modeling",
    "icon": "tabler-schema",
    "description": "Schema documentation hub and source-verified capability map.",
    "keywords": [
      "schema",
      "schema",
      "rawmongo"
    ],
    "sourceRefs": [
      "migration/schema.js",
      "schema/index.js"
    ],
    "pageId": "rawmongo-schema",
    "public": true
  },
  {
    "id": "rawmongo-session",
    "slug": "session",
    "label": "Session",
    "group": "advanced",
    "icon": "tabler-arrows-exchange",
    "description": "Session documentation hub and source-verified capability map.",
    "keywords": [
      "session",
      "session",
      "rawmongo"
    ],
    "sourceRefs": [
      "driver/session.js",
      "core/session-pool.js"
    ],
    "pageId": "rawmongo-session",
    "public": true
  },
  {
    "id": "rawmongo-validator",
    "slug": "validator",
    "label": "Validator",
    "group": "data-modeling",
    "icon": "tabler-checkup-list",
    "description": "Validator documentation hub and source-verified capability map.",
    "keywords": [
      "validator",
      "validator",
      "rawmongo"
    ],
    "sourceRefs": [
      "orm/validator.js",
      "orm/validation-strategy.js"
    ],
    "pageId": "rawmongo-validator",
    "public": true
  }
]);

const PAGE_DEFINITIONS = [
  [
    1,
    "start",
    "",
    "RawMongo",
    {
      "index": true
    }
  ],
  [
    2,
    "start",
    "quick-start",
    "60-Second Quick Start",
    {}
  ],
  [
    3,
    "start",
    "installation-and-runtime-requirements",
    "Installation and Runtime Requirements",
    {}
  ],
  [
    4,
    "start",
    "configuration",
    "Configure the Default Connection",
    {}
  ],
  [
    5,
    "start",
    "first-driver-crud",
    "First Driver CRUD",
    {}
  ],
  [
    6,
    "start",
    "first-model-crud",
    "First Model CRUD",
    {}
  ],
  [
    7,
    "start",
    "driver-vs-orm",
    "Driver API vs ORM API",
    {}
  ],
  [
    8,
    "start",
    "topology-capability-map",
    "Topology Capability Map",
    {}
  ],
  [
    9,
    "start",
    "profiles",
    "Profiles at a Glance",
    {}
  ],
  [
    10,
    "start",
    "next-steps",
    "Where to Go Next",
    {}
  ],
  [
    11,
    "article-platform",
    "learn",
    "Learn RawMongo",
    {
      "pageType": "tutorial",
      "badge": "Learn",
      "badgeTone": "success",
      "index": true
    }
  ],
  [
    12,
    "article-platform",
    "learn/article-platform",
    "Tutorial Overview",
    {
      "index": true
    }
  ],
  [
    13,
    "article-platform",
    "learn/article-platform/setup",
    "Project and Connection Setup",
    {}
  ],
  [
    14,
    "article-platform",
    "learn/article-platform/create-collection",
    "Create the Articles Collection",
    {}
  ],
  [
    15,
    "article-platform",
    "learn/article-platform/driver-crud",
    "Insert and Read Documents",
    {}
  ],
  [
    16,
    "article-platform",
    "learn/article-platform/stream-results",
    "Stream Query Results",
    {}
  ],
  [
    17,
    "article-platform",
    "learn/article-platform/model",
    "Create the Article Model",
    {}
  ],
  [
    18,
    "article-platform",
    "learn/article-platform/attributes-casts-validation",
    "Attributes, Casts, and Validation",
    {}
  ],
  [
    19,
    "article-platform",
    "learn/article-platform/query-builder",
    "Query with `QueryBuilder`",
    {}
  ],
  [
    20,
    "article-platform",
    "learn/article-platform/relations",
    "Authors, Categories, and Relations",
    {}
  ],
  [
    21,
    "article-platform",
    "learn/article-platform/schema-indexes",
    "Indexes and Desired-State Schema",
    {}
  ],
  [
    22,
    "article-platform",
    "learn/article-platform/migration",
    "Create and Run a Migration",
    {}
  ],
  [
    23,
    "article-platform",
    "learn/article-platform/optimistic-concurrency",
    "Add Optimistic Concurrency",
    {}
  ],
  [
    24,
    "article-platform",
    "learn/article-platform/transaction",
    "Publish inside a Transaction",
    {}
  ],
  [
    25,
    "article-platform",
    "learn/article-platform/outbox-domain-event",
    "Emit a Domain Event through the Outbox",
    {}
  ],
  [
    26,
    "article-platform",
    "learn/article-platform/query-cache",
    "Add Query Caching",
    {}
  ],
  [
    27,
    "article-platform",
    "learn/article-platform/testing",
    "Test with RawMongo Testing Primitives",
    {}
  ],
  [
    28,
    "article-platform",
    "learn/article-platform/observability",
    "Add Health, Metrics, and Diagnostics",
    {}
  ],
  [
    29,
    "article-platform",
    "learn/article-platform/replica-set-deployment",
    "Deploy to a Replica Set",
    {}
  ],
  [
    30,
    "core-concepts",
    "concepts",
    "RawMongo's Seven Layers",
    {
      "index": true
    }
  ],
  [
    31,
    "core-concepts",
    "concepts/rawmongo-and-mongodb",
    "RawMongo and MongoDB",
    {}
  ],
  [
    32,
    "core-concepts",
    "concepts/rawmongo-and-rawbson",
    "RawMongo and RawBSON",
    {}
  ],
  [
    33,
    "core-concepts",
    "concepts/layer-boundaries",
    "Driver, ORM, Enterprise, and Studio Boundaries",
    {}
  ],
  [
    34,
    "core-concepts",
    "concepts/ownership",
    "Connection and Resource Ownership",
    {}
  ],
  [
    35,
    "core-concepts",
    "concepts/operation-lifecycle",
    "The Operation Lifecycle",
    {}
  ],
  [
    36,
    "core-concepts",
    "concepts/delivery-semantics",
    "Delivery Semantics",
    {}
  ],
  [
    37,
    "core-concepts",
    "concepts/topology-guarantees",
    "Topology and Capability Guarantees",
    {}
  ],
  [
    38,
    "core-concepts",
    "concepts/consistency-durability",
    "Consistency and Durability",
    {}
  ],
  [
    39,
    "core-concepts",
    "concepts/errors-recovery",
    "Error and Recovery Model",
    {}
  ],
  [
    40,
    "core-concepts",
    "concepts/non-blocking",
    "Non-Blocking I/O and Cooperative Work",
    {}
  ],
  [
    41,
    "core-concepts",
    "concepts/memory-backpressure",
    "Memory and Backpressure Model",
    {}
  ],
  [
    42,
    "core-concepts",
    "concepts/compatibility",
    "Public API Stability and Compatibility",
    {}
  ],
  [
    43,
    "bson",
    "bson",
    "BSON in RawMongo",
    {
      "index": true
    }
  ],
  [
    44,
    "bson",
    "bson/binary-codec-verification",
    "Binary Codec Verification",
    {}
  ],
  [
    45,
    "bson",
    "bson/object-id-and-identifier-strategy",
    "ObjectId and Identifier Strategy",
    {}
  ],
  [
    46,
    "bson",
    "bson/dates-and-timestamps",
    "Dates and Timestamps",
    {}
  ],
  [
    47,
    "bson",
    "bson/integer-and-decimal-types",
    "Integer and Decimal Types",
    {}
  ],
  [
    48,
    "bson",
    "bson/binary-and-uuid-values",
    "Binary and UUID Values",
    {}
  ],
  [
    49,
    "bson",
    "bson/nested-documents-and-arrays",
    "Nested Documents and Arrays",
    {}
  ],
  [
    50,
    "bson",
    "bson/bson-and-message-size-limits",
    "BSON and Message Size Limits",
    {}
  ],
  [
    51,
    "bson",
    "bson/encoding-ownership-and-released-buffers",
    "Encoding Ownership and Released Buffers",
    {}
  ],
  [
    52,
    "bson",
    "bson/segmented-wire-messages",
    "Segmented Wire Messages",
    {}
  ],
  [
    53,
    "bson",
    "bson/safe-bson-input-and-security-budgets",
    "Safe BSON Input and Security Budgets",
    {}
  ],
  [
    54,
    "bson",
    "bson/rawbson-boundary",
    "RawBSON Documentation Boundary",
    {}
  ],
  [
    55,
    "reliability",
    "reliability",
    "Operation Runtime Overview",
    {
      "index": true
    }
  ],
  [
    56,
    "reliability",
    "reliability/operation-context",
    "`OperationContext`",
    {}
  ],
  [
    57,
    "reliability",
    "reliability/command-classification",
    "Command Classification",
    {}
  ],
  [
    58,
    "reliability",
    "reliability/command-descriptors",
    "Command Descriptors",
    {}
  ],
  [
    59,
    "reliability",
    "reliability/operation-phases",
    "Operation Phases",
    {}
  ],
  [
    60,
    "reliability",
    "reliability/execution-records-and-history",
    "Execution Records and History",
    {}
  ],
  [
    61,
    "reliability",
    "reliability/absolute-deadlines",
    "Absolute Deadlines",
    {}
  ],
  [
    62,
    "reliability",
    "reliability/abort-signal-and-cancellation",
    "AbortSignal and Cancellation",
    {}
  ],
  [
    63,
    "reliability",
    "reliability/server-selection-budget",
    "Server Selection Budget",
    {}
  ],
  [
    64,
    "reliability",
    "reliability/pool-checkout-budget",
    "Pool Checkout Budget",
    {}
  ],
  [
    65,
    "reliability",
    "reliability/retry-budget",
    "Retry Budget",
    {}
  ],
  [
    66,
    "reliability",
    "reliability/admission-control",
    "Admission Control",
    {}
  ],
  [
    67,
    "reliability",
    "reliability/client-and-pool-resource-budgets",
    "Client and Pool Resource Budgets",
    {}
  ],
  [
    68,
    "reliability",
    "reliability/wait-queues-and-bounded-deques",
    "Wait Queues and Bounded Deques",
    {}
  ],
  [
    69,
    "reliability",
    "reliability/inbound-and-outbound-backpressure",
    "Inbound and Outbound Backpressure",
    {}
  ],
  [
    70,
    "reliability",
    "reliability/delivery-states",
    "Delivery States",
    {}
  ],
  [
    71,
    "reliability",
    "reliability/write-attempt-detection",
    "Write Attempt Detection",
    {}
  ],
  [
    72,
    "reliability",
    "reliability/retryable-reads",
    "Retryable Reads",
    {}
  ],
  [
    73,
    "reliability",
    "reliability/retryable-writes",
    "Retryable Writes",
    {}
  ],
  [
    74,
    "reliability",
    "reliability/idempotency-and-statement-ids",
    "Idempotency and Statement IDs",
    {}
  ],
  [
    75,
    "reliability",
    "reliability/write-result-normalization",
    "Write Result Normalization",
    {}
  ],
  [
    76,
    "reliability",
    "reliability/acknowledged-vs-unacknowledged-writes",
    "Acknowledged vs Unacknowledged Writes",
    {}
  ],
  [
    77,
    "reliability",
    "reliability/post-acknowledgement-coordination",
    "Post-Acknowledgement Coordination",
    {}
  ],
  [
    78,
    "reliability",
    "reliability/cache-codec-and-observer-failure-policies",
    "Cache, Codec, and Observer Failure Policies",
    {}
  ],
  [
    79,
    "reliability",
    "reliability/destructive-intent",
    "Destructive Intent",
    {}
  ],
  [
    80,
    "reliability",
    "reliability/operation-metadata",
    "Operation Metadata",
    {}
  ],
  [
    81,
    "reliability",
    "reliability/command-redaction",
    "Command Redaction",
    {}
  ],
  [
    82,
    "reliability",
    "reliability/error-normalization",
    "Error Normalization",
    {}
  ],
  [
    83,
    "reliability",
    "reliability/unknown-outcomes-and-recovery",
    "Unknown Outcomes and Recovery",
    {}
  ],
  [
    84,
    "reliability",
    "reliability/reliability-testing",
    "Reliability Testing",
    {}
  ],
  [
    85,
    "enterprise",
    "enterprise",
    "Enterprise Persistence Overview",
    {
      "index": true
    }
  ],
  [
    86,
    "enterprise",
    "enterprise/unit-of-work",
    "Unit of Work",
    {}
  ],
  [
    87,
    "enterprise",
    "enterprise/identity-map",
    "Identity Map",
    {}
  ],
  [
    88,
    "enterprise",
    "enterprise/tracking-new-dirty-and-removed-models",
    "Tracking New, Dirty, and Removed Models",
    {}
  ],
  [
    89,
    "enterprise",
    "enterprise/capacity-and-memory-limits",
    "Capacity and Memory Limits",
    {}
  ],
  [
    90,
    "enterprise",
    "enterprise/flush-planning",
    "Flush Planning",
    {}
  ],
  [
    91,
    "enterprise",
    "enterprise/transaction-ownership",
    "Transaction Ownership",
    {}
  ],
  [
    92,
    "enterprise",
    "enterprise/domain-events",
    "Domain Events",
    {}
  ],
  [
    93,
    "enterprise",
    "enterprise/aggregate-event-collection",
    "Aggregate Event Collection",
    {}
  ],
  [
    94,
    "enterprise",
    "enterprise/post-commit-callbacks",
    "Post-Commit Callbacks",
    {}
  ],
  [
    95,
    "enterprise",
    "enterprise/post-rollback-callbacks",
    "Post-Rollback Callbacks",
    {}
  ],
  [
    96,
    "enterprise",
    "enterprise/outbox-dispatcher",
    "Outbox Dispatcher",
    {}
  ],
  [
    97,
    "enterprise",
    "enterprise/outbox-leases-and-fencing",
    "Outbox Leases and Fencing",
    {}
  ],
  [
    98,
    "enterprise",
    "enterprise/retry-and-dead-letter-handling",
    "Retry and Dead-Letter Handling",
    {}
  ],
  [
    99,
    "enterprise",
    "enterprise/audit-trail",
    "AuditTrail",
    {}
  ],
  [
    100,
    "enterprise",
    "enterprise/audit-chain-and-ledger",
    "Audit Chain and Ledger",
    {}
  ],
  [
    101,
    "enterprise",
    "enterprise/audit-verification",
    "Audit Verification",
    {}
  ],
  [
    102,
    "enterprise",
    "enterprise/transactional-audit-and-outbox",
    "Transactional Audit and Outbox",
    {}
  ],
  [
    103,
    "enterprise",
    "enterprise/failure-after-database-commit",
    "Failure after Database Commit",
    {}
  ],
  [
    104,
    "enterprise",
    "enterprise/failure-before-database-commit",
    "Failure before Database Commit",
    {}
  ],
  [
    105,
    "enterprise",
    "enterprise/unknown-transaction-outcome",
    "Unknown Transaction Outcome",
    {}
  ],
  [
    106,
    "enterprise",
    "enterprise/enterprise-recovery-procedures",
    "Enterprise Recovery Procedures",
    {}
  ],
  [
    107,
    "integrations",
    "integrations",
    "RawMongoServiceProvider",
    {
      "index": true
    }
  ],
  [
    108,
    "integrations",
    "integrations/configuration-ownership",
    "Configuration Ownership",
    {}
  ],
  [
    109,
    "integrations",
    "integrations/config-database-js",
    "`config/database.js`",
    {}
  ],
  [
    110,
    "integrations",
    "integrations/config-rawmongo-js",
    "`config/rawmongo.js`",
    {}
  ],
  [
    111,
    "integrations",
    "integrations/canonical-service-bindings",
    "Canonical Service Bindings",
    {}
  ],
  [
    112,
    "integrations",
    "integrations/application-helpers",
    "Application Helpers",
    {}
  ],
  [
    113,
    "integrations",
    "integrations/default-and-named-connections",
    "Default and Named Connections",
    {}
  ],
  [
    114,
    "integrations",
    "integrations/boot-and-eager-connections",
    "Boot and Eager Connections",
    {}
  ],
  [
    115,
    "integrations",
    "integrations/lazy-connections",
    "Lazy Connections",
    {}
  ],
  [
    116,
    "integrations",
    "integrations/fail-fast-startup",
    "Fail-Fast Startup",
    {}
  ],
  [
    117,
    "integrations",
    "integrations/graceful-teardown",
    "Graceful Teardown",
    {}
  ],
  [
    118,
    "integrations",
    "integrations/request-mongo-context",
    "Request Mongo Context",
    {}
  ],
  [
    119,
    "integrations",
    "integrations/tenant-context",
    "Tenant Context",
    {}
  ],
  [
    120,
    "integrations",
    "integrations/cache-integration",
    "Cache Integration",
    {}
  ],
  [
    121,
    "integrations",
    "integrations/validator-integration",
    "Validator Integration",
    {}
  ],
  [
    122,
    "integrations",
    "integrations/events-integration",
    "Events Integration",
    {}
  ],
  [
    123,
    "integrations",
    "integrations/redis-integration",
    "Redis Integration",
    {}
  ],
  [
    124,
    "integrations",
    "integrations/faker-integration",
    "Faker Integration",
    {}
  ],
  [
    125,
    "integrations",
    "integrations/raw-node-auth-integration",
    "RawNode Auth Integration",
    {}
  ],
  [
    126,
    "integrations",
    "integrations/raw-node-access-integration",
    "RawNode Access Integration",
    {}
  ],
  [
    127,
    "integrations",
    "integrations/raw-node-session-integration",
    "RawNode Session Integration",
    {}
  ],
  [
    128,
    "integrations",
    "integrations/http-controllers-and-middleware",
    "HTTP Controllers and Middleware",
    {}
  ],
  [
    129,
    "integrations",
    "integrations/live-and-web-socket-integration",
    "Live and WebSocket Integration",
    {}
  ],
  [
    130,
    "integrations",
    "integrations/editor-persistence",
    "Editor Persistence",
    {}
  ],
  [
    131,
    "integrations",
    "integrations/security-integration",
    "Security Integration",
    {}
  ],
  [
    132,
    "integrations",
    "integrations/logger-and-monitor-integration",
    "Logger and Monitor Integration",
    {}
  ],
  [
    133,
    "integrations",
    "integrations/console-integration",
    "Console Integration",
    {}
  ],
  [
    134,
    "integrations",
    "integrations/testing-in-a-raw-node-application",
    "Testing in a RawNode Application",
    {}
  ],
  [
    135,
    "mongo",
    "driver",
    "Native Driver",
    {
      "pageType": "concept",
      "badge": "Driver",
      "badgeTone": "primary",
      "index": true
    }
  ],
  [
    136,
    "mongo",
    "mongo",
    "Mongo Facade",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    137,
    "mongo",
    "mongo/default-connection",
    "Default Connection",
    {}
  ],
  [
    138,
    "mongo",
    "mongo/named-connections",
    "Named Connections",
    {}
  ],
  [
    139,
    "mongo",
    "mongo/select-a-database",
    "Select a Database",
    {}
  ],
  [
    140,
    "mongo",
    "mongo/resolve-a-collection",
    "Resolve a Collection",
    {}
  ],
  [
    141,
    "mongo",
    "mongo/driver-access-from-the-facade",
    "Driver Access from the Facade",
    {}
  ],
  [
    142,
    "mongo",
    "mongo/runtime-inspection",
    "Runtime Inspection",
    {}
  ],
  [
    143,
    "mongo",
    "mongo/connection-ownership",
    "Connection Ownership",
    {}
  ],
  [
    144,
    "mongo-client",
    "mongo-client",
    "MongoClient Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    145,
    "mongo-client",
    "mongo-client/construct-a-client",
    "Construct a Client",
    {}
  ],
  [
    146,
    "mongo-client",
    "mongo-client/connect-and-await-readiness",
    "Connect and Await Readiness",
    {}
  ],
  [
    147,
    "mongo-client",
    "mongo-client/connection-state",
    "Connection State",
    {}
  ],
  [
    148,
    "mongo-client",
    "mongo-client/select-a-database",
    "Select a Database",
    {}
  ],
  [
    149,
    "mongo-client",
    "mongo-client/execute-a-command",
    "Execute a Command",
    {}
  ],
  [
    150,
    "mongo-client",
    "mongo-client/start-a-session",
    "Start a Session",
    {}
  ],
  [
    151,
    "mongo-client",
    "mongo-client/middleware-and-extension-registries",
    "Middleware and Extension Registries",
    {}
  ],
  [
    152,
    "mongo-client",
    "mongo-client/metrics-tracing-and-flight-recording",
    "Metrics, Tracing, and Flight Recording",
    {}
  ],
  [
    153,
    "mongo-client",
    "mongo-client/credential-rotation",
    "Credential Rotation",
    {}
  ],
  [
    154,
    "mongo-client",
    "mongo-client/tls-context-rotation",
    "TLS Context Rotation",
    {}
  ],
  [
    155,
    "mongo-client",
    "mongo-client/close-and-async-disposal",
    "Close and Async Disposal",
    {}
  ],
  [
    156,
    "connection",
    "connection/mongo-db-uri-structure",
    "MongoDB URI Structure",
    {}
  ],
  [
    157,
    "connection",
    "connection/host-lists-and-ports",
    "Host Lists and Ports",
    {}
  ],
  [
    158,
    "connection",
    "connection/database-selection",
    "Database Selection",
    {}
  ],
  [
    159,
    "connection",
    "connection/credentials-and-authentication-source",
    "Credentials and Authentication Source",
    {}
  ],
  [
    160,
    "connection",
    "connection/replica-set-options",
    "Replica Set Options",
    {}
  ],
  [
    161,
    "connection",
    "connection/direct-connections",
    "Direct Connections",
    {}
  ],
  [
    162,
    "connection",
    "connection/load-balanced-connections",
    "Load-Balanced Connections",
    {}
  ],
  [
    163,
    "connection",
    "connection/uri-parsing-and-resolution",
    "URI Parsing and Resolution",
    {}
  ],
  [
    164,
    "connection",
    "connection/uri-redaction",
    "URI Redaction",
    {}
  ],
  [
    165,
    "connection",
    "connection/multiple-named-connections",
    "Multiple Named Connections",
    {}
  ],
  [
    166,
    "db",
    "db",
    "Db Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    167,
    "db",
    "db/collection-access",
    "Collection Access",
    {}
  ],
  [
    168,
    "db",
    "db/database-commands",
    "Database Commands",
    {}
  ],
  [
    169,
    "db",
    "db/list-collections",
    "List Collections",
    {}
  ],
  [
    170,
    "db",
    "db/create-rename-and-drop-collections",
    "Create, Rename, and Drop Collections",
    {}
  ],
  [
    171,
    "db",
    "db/database-level-read-preference-and-concerns",
    "Database-Level Read Preference and Concerns",
    {}
  ],
  [
    172,
    "db",
    "db/watch-database-changes",
    "Watch Database Changes",
    {}
  ],
  [
    173,
    "db",
    "db/admin-access",
    "Admin Access",
    {}
  ],
  [
    174,
    "collection",
    "collection",
    "Collection Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    175,
    "collection",
    "collection/find-one",
    "`findOne`",
    {}
  ],
  [
    176,
    "collection",
    "collection/find",
    "`find`",
    {}
  ],
  [
    177,
    "collection",
    "collection/insert-one",
    "`insertOne`",
    {}
  ],
  [
    178,
    "collection",
    "collection/insert-many",
    "`insertMany`",
    {}
  ],
  [
    179,
    "collection",
    "collection/update-one",
    "`updateOne`",
    {}
  ],
  [
    180,
    "collection",
    "collection/update-many",
    "`updateMany`",
    {}
  ],
  [
    181,
    "collection",
    "collection/replace-one",
    "`replaceOne`",
    {}
  ],
  [
    182,
    "collection",
    "collection/delete-one",
    "`deleteOne`",
    {}
  ],
  [
    183,
    "collection",
    "collection/delete-many",
    "`deleteMany`",
    {}
  ],
  [
    184,
    "collection",
    "collection/find-and-modify-operations",
    "Find-and-Modify Operations",
    {}
  ],
  [
    185,
    "collection",
    "collection/counts-and-distinct-values",
    "Counts and Distinct Values",
    {}
  ],
  [
    186,
    "collection",
    "collection/aggregation",
    "Aggregation",
    {}
  ],
  [
    187,
    "collection",
    "collection/bulk-writes",
    "Bulk Writes",
    {}
  ],
  [
    188,
    "collection",
    "collection/index-management",
    "Index Management",
    {}
  ],
  [
    189,
    "collection",
    "collection/search-index-management",
    "Search Index Management",
    {}
  ],
  [
    190,
    "collection",
    "collection/collection-validation-and-statistics",
    "Collection Validation and Statistics",
    {}
  ],
  [
    191,
    "collection",
    "collection/watch-collection-changes",
    "Watch Collection Changes",
    {}
  ],
  [
    192,
    "collection",
    "collection/destructive-intent",
    "Destructive Intent",
    {}
  ],
  [
    193,
    "collection",
    "collection/write-result-shapes",
    "Write Result Shapes",
    {}
  ],
  [
    194,
    "query-documents",
    "collection/queries/filter-fundamentals",
    "Filter Fundamentals",
    {}
  ],
  [
    195,
    "query-documents",
    "collection/queries/comparison-operators",
    "Comparison Operators",
    {}
  ],
  [
    196,
    "query-documents",
    "collection/queries/logical-operators",
    "Logical Operators",
    {}
  ],
  [
    197,
    "query-documents",
    "collection/queries/array-and-nested-path-queries",
    "Array and Nested-Path Queries",
    {}
  ],
  [
    198,
    "query-documents",
    "collection/queries/projection",
    "Projection",
    {}
  ],
  [
    199,
    "query-documents",
    "collection/queries/sort-skip-and-limit",
    "Sort, Skip, and Limit",
    {}
  ],
  [
    200,
    "query-documents",
    "collection/queries/collation-and-hints",
    "Collation and Hints",
    {}
  ],
  [
    201,
    "query-documents",
    "collection/queries/update-operators",
    "Update Operators",
    {}
  ],
  [
    202,
    "query-documents",
    "collection/queries/array-filters",
    "Array Filters",
    {}
  ],
  [
    203,
    "query-documents",
    "collection/queries/pipeline-updates",
    "Pipeline Updates",
    {}
  ],
  [
    204,
    "query-documents",
    "collection/queries/replacement-documents",
    "Replacement Documents",
    {}
  ],
  [
    205,
    "query-documents",
    "collection/queries/upserts-and-idempotency",
    "Upserts and Idempotency",
    {}
  ],
  [
    206,
    "query-documents",
    "collection/queries/safe-dynamic-filters",
    "Safe Dynamic Filters",
    {}
  ],
  [
    207,
    "query-documents",
    "collection/queries/query-fingerprints-and-redaction",
    "Query Fingerprints and Redaction",
    {}
  ],
  [
    208,
    "cursor",
    "cursor",
    "Cursor Lifecycle",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    209,
    "cursor",
    "cursor/async-iteration",
    "Async Iteration",
    {}
  ],
  [
    210,
    "cursor",
    "cursor/next-try-next-and-has-next",
    "`next`, `tryNext`, and `hasNext`",
    {}
  ],
  [
    211,
    "cursor",
    "cursor/batch-size",
    "Batch Size",
    {}
  ],
  [
    212,
    "cursor",
    "cursor/limits-and-byte-budgets",
    "Limits and Byte Budgets",
    {}
  ],
  [
    213,
    "cursor",
    "cursor/cursor-deadlines-and-cancellation",
    "Cursor Deadlines and Cancellation",
    {}
  ],
  [
    214,
    "cursor",
    "cursor/cursor-prefetch",
    "Cursor Prefetch",
    {}
  ],
  [
    215,
    "cursor",
    "cursor/stream-integration",
    "Stream Integration",
    {}
  ],
  [
    216,
    "cursor",
    "cursor/close-and-disposal",
    "Close and Disposal",
    {}
  ],
  [
    217,
    "cursor",
    "cursor/cursor-errors",
    "Cursor Errors",
    {}
  ],
  [
    218,
    "cursor",
    "cursor/pagination-patterns",
    "Pagination Patterns",
    {}
  ],
  [
    219,
    "cursor",
    "cursor/chunking-large-datasets",
    "Chunking Large Datasets",
    {}
  ],
  [
    220,
    "aggregation-bulk",
    "collection/aggregation/aggregation-pipelines",
    "Aggregation Pipelines",
    {}
  ],
  [
    221,
    "aggregation-bulk",
    "collection/aggregation/aggregation-cursor",
    "Aggregation Cursor",
    {}
  ],
  [
    222,
    "aggregation-bulk",
    "collection/aggregation/lookup-and-unwind",
    "Lookup and Unwind",
    {}
  ],
  [
    223,
    "aggregation-bulk",
    "collection/aggregation/pipeline-execution-limits",
    "Pipeline Execution Limits",
    {}
  ],
  [
    224,
    "aggregation-bulk",
    "collection/aggregation/bulk-operation-normalization",
    "Bulk Operation Normalization",
    {}
  ],
  [
    225,
    "aggregation-bulk",
    "collection/aggregation/ordered-vs-unordered-bulk-writes",
    "Ordered vs Unordered Bulk Writes",
    {}
  ],
  [
    226,
    "aggregation-bulk",
    "collection/aggregation/batch-planning",
    "Batch Planning",
    {}
  ],
  [
    227,
    "aggregation-bulk",
    "collection/aggregation/partial-results-and-delivery-state",
    "Partial Results and Delivery State",
    {}
  ],
  [
    228,
    "aggregation-bulk",
    "collection/aggregation/bulk-failure-recovery",
    "Bulk Failure Recovery",
    {}
  ],
  [
    229,
    "admin",
    "admin",
    "Admin Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    230,
    "admin",
    "admin/ping-and-server-status",
    "Ping and Server Status",
    {}
  ],
  [
    231,
    "admin",
    "admin/database-listing",
    "Database Listing",
    {}
  ],
  [
    232,
    "admin",
    "admin/user-and-role-commands",
    "User and Role Commands",
    {}
  ],
  [
    233,
    "admin",
    "admin/replica-set-and-sharding-commands",
    "Replica Set and Sharding Commands",
    {}
  ],
  [
    234,
    "admin",
    "admin/profiling-and-diagnostics",
    "Profiling and Diagnostics",
    {}
  ],
  [
    235,
    "admin",
    "admin/administrative-safety",
    "Administrative Safety",
    {}
  ],
  [
    236,
    "admin",
    "admin/admin-error-handling",
    "Admin Error Handling",
    {}
  ],
  [
    237,
    "driver-auth",
    "auth",
    "Authentication Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    238,
    "driver-auth",
    "auth/scram-sha-256",
    "SCRAM-SHA-256",
    {}
  ],
  [
    239,
    "driver-auth",
    "auth/scram-sha-1",
    "SCRAM-SHA-1",
    {}
  ],
  [
    240,
    "driver-auth",
    "auth/x-509",
    "X.509",
    {}
  ],
  [
    241,
    "driver-auth",
    "auth/plain",
    "PLAIN",
    {}
  ],
  [
    242,
    "driver-auth",
    "auth/authentication-source",
    "Authentication Source",
    {}
  ],
  [
    243,
    "driver-auth",
    "auth/mechanism-registry",
    "Mechanism Registry",
    {}
  ],
  [
    244,
    "driver-auth",
    "auth/credential-rotation",
    "Credential Rotation",
    {}
  ],
  [
    245,
    "driver-auth",
    "auth/authentication-timeouts",
    "Authentication Timeouts",
    {}
  ],
  [
    246,
    "driver-auth",
    "auth/authentication-failures",
    "Authentication Failures",
    {}
  ],
  [
    247,
    "tls",
    "auth/tls/tls-overview",
    "TLS Overview",
    {}
  ],
  [
    248,
    "tls",
    "auth/tls/ca-certificate-and-key-material",
    "CA, Certificate, and Key Material",
    {}
  ],
  [
    249,
    "tls",
    "auth/tls/server-name-verification",
    "Server Name Verification",
    {}
  ],
  [
    250,
    "tls",
    "auth/tls/reject-unauthorized-policy",
    "Reject Unauthorized Policy",
    {}
  ],
  [
    251,
    "tls",
    "auth/tls/tls-context-rotation",
    "TLS Context Rotation",
    {}
  ],
  [
    252,
    "tls",
    "auth/tls/secret-handling-and-redaction",
    "Secret Handling and Redaction",
    {}
  ],
  [
    253,
    "tls",
    "auth/tls/production-tls-checklist",
    "Production TLS Checklist",
    {}
  ],
  [
    254,
    "session",
    "session",
    "Client Sessions",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    255,
    "session",
    "session/explicit-and-implicit-sessions",
    "Explicit and Implicit Sessions",
    {}
  ],
  [
    256,
    "session",
    "session/causal-consistency",
    "Causal Consistency",
    {}
  ],
  [
    257,
    "session",
    "session/cluster-and-operation-time",
    "Cluster and Operation Time",
    {}
  ],
  [
    258,
    "session",
    "session/session-pooling",
    "Session Pooling",
    {}
  ],
  [
    259,
    "session",
    "session/session-lifecycle",
    "Session Lifecycle",
    {}
  ],
  [
    260,
    "session",
    "session/pinned-resources",
    "Pinned Resources",
    {}
  ],
  [
    261,
    "session",
    "session/session-errors",
    "Session Errors",
    {}
  ],
  [
    262,
    "transactions",
    "session/transactions/transaction-requirements",
    "Transaction Requirements",
    {}
  ],
  [
    263,
    "transactions",
    "session/transactions/start-commit-and-abort",
    "Start, Commit, and Abort",
    {}
  ],
  [
    264,
    "transactions",
    "session/transactions/with-transaction",
    "`withTransaction`",
    {}
  ],
  [
    265,
    "transactions",
    "session/transactions/read-and-write-concerns",
    "Read and Write Concerns",
    {}
  ],
  [
    266,
    "transactions",
    "session/transactions/transaction-numbers-and-statement-ids",
    "Transaction Numbers and Statement IDs",
    {}
  ],
  [
    267,
    "transactions",
    "session/transactions/retryable-commit",
    "Retryable Commit",
    {}
  ],
  [
    268,
    "transactions",
    "session/transactions/unknown-commit-result",
    "Unknown Commit Result",
    {}
  ],
  [
    269,
    "transactions",
    "session/transactions/transient-transaction-errors",
    "Transient Transaction Errors",
    {}
  ],
  [
    270,
    "transactions",
    "session/transactions/post-commit-work",
    "Post-Commit Work",
    {}
  ],
  [
    271,
    "transactions",
    "session/transactions/transaction-cleanup",
    "Transaction Cleanup",
    {}
  ],
  [
    272,
    "change-stream",
    "change-stream",
    "Change Streams",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    273,
    "change-stream",
    "change-stream/watch-a-collection-database-or-client",
    "Watch a Collection, Database, or Client",
    {}
  ],
  [
    274,
    "change-stream",
    "change-stream/resume-tokens",
    "Resume Tokens",
    {}
  ],
  [
    275,
    "change-stream",
    "change-stream/resume-after-and-start-after",
    "`resumeAfter` and `startAfter`",
    {}
  ],
  [
    276,
    "change-stream",
    "change-stream/resume-attempts",
    "Resume Attempts",
    {}
  ],
  [
    277,
    "change-stream",
    "change-stream/checkpoint-persistence",
    "Checkpoint Persistence",
    {}
  ],
  [
    278,
    "change-stream",
    "change-stream/async-iteration",
    "Async Iteration",
    {}
  ],
  [
    279,
    "change-stream",
    "change-stream/cancellation-and-close",
    "Cancellation and Close",
    {}
  ],
  [
    280,
    "change-stream",
    "change-stream/history-loss-and-recovery",
    "History Loss and Recovery",
    {}
  ],
  [
    281,
    "change-stream",
    "change-stream/production-change-stream-patterns",
    "Production Change Stream Patterns",
    {}
  ],
  [
    282,
    "gridfs",
    "gridfs",
    "GridFS Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    283,
    "gridfs",
    "gridfs/buckets-and-collections",
    "Buckets and Collections",
    {}
  ],
  [
    284,
    "gridfs",
    "gridfs/upload-streams",
    "Upload Streams",
    {}
  ],
  [
    285,
    "gridfs",
    "gridfs/download-streams",
    "Download Streams",
    {}
  ],
  [
    286,
    "gridfs",
    "gridfs/chunk-size",
    "Chunk Size",
    {}
  ],
  [
    287,
    "gridfs",
    "gridfs/concurrency-and-batch-byte-limits",
    "Concurrency and Batch Byte Limits",
    {}
  ],
  [
    288,
    "gridfs",
    "gridfs/file-metadata",
    "File Metadata",
    {}
  ],
  [
    289,
    "gridfs",
    "gridfs/find-rename-and-delete",
    "Find, Rename, and Delete",
    {}
  ],
  [
    290,
    "gridfs",
    "gridfs/integrity-verification",
    "Integrity Verification",
    {}
  ],
  [
    291,
    "gridfs",
    "gridfs/interrupted-upload-recovery",
    "Interrupted Upload Recovery",
    {}
  ],
  [
    292,
    "gridfs",
    "gridfs/grid-fs-metrics-and-events",
    "GridFS Metrics and Events",
    {}
  ],
  [
    293,
    "gridfs",
    "gridfs/production-file-workloads",
    "Production File Workloads",
    {}
  ],
  [
    294,
    "model",
    "orm",
    "ORM & Application Data Layer",
    {
      "pageType": "concept",
      "badge": "ORM",
      "badgeTone": "success",
      "index": true
    }
  ],
  [
    295,
    "model",
    "model",
    "Model Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    296,
    "model",
    "model/define-a-model",
    "Define a Model",
    {}
  ],
  [
    297,
    "model",
    "model/collection-and-connection-binding",
    "Collection and Connection Binding",
    {}
  ],
  [
    298,
    "model",
    "model/compiled-model-definition",
    "Compiled Model Definition",
    {}
  ],
  [
    299,
    "model",
    "model/model-construction-and-hydration",
    "Model Construction and Hydration",
    {}
  ],
  [
    300,
    "model",
    "model/create-find-save-and-delete",
    "Create, Find, Save, and Delete",
    {}
  ],
  [
    301,
    "model",
    "model/original-state-and-dirty-tracking",
    "Original State and Dirty Tracking",
    {}
  ],
  [
    302,
    "model",
    "model/atomic-mutation-planning",
    "Atomic Mutation Planning",
    {}
  ],
  [
    303,
    "model",
    "model/identity-filters",
    "Identity Filters",
    {}
  ],
  [
    304,
    "model",
    "model/optimistic-concurrency",
    "Optimistic Concurrency",
    {}
  ],
  [
    305,
    "model",
    "model/timestamps",
    "Timestamps",
    {}
  ],
  [
    306,
    "model",
    "model/soft-deletion-and-restore",
    "Soft Deletion and Restore",
    {}
  ],
  [
    307,
    "model",
    "model/model-hooks",
    "Model Hooks",
    {}
  ],
  [
    308,
    "model",
    "model/model-events",
    "Model Events",
    {}
  ],
  [
    309,
    "model",
    "model/model-serialization",
    "Model Serialization",
    {}
  ],
  [
    310,
    "model",
    "model/hidden-visible-and-appended-fields",
    "Hidden, Visible, and Appended Fields",
    {}
  ],
  [
    311,
    "model",
    "model/virtual-attributes",
    "Virtual Attributes",
    {}
  ],
  [
    312,
    "model",
    "model/strict-schemas",
    "Strict Schemas",
    {}
  ],
  [
    313,
    "model",
    "model/model-diagnostics",
    "Model Diagnostics",
    {}
  ],
  [
    314,
    "model",
    "model/model-testing",
    "Model Testing",
    {}
  ],
  [
    315,
    "attributes",
    "model/attributes/attribute-access",
    "Attribute Access",
    {}
  ],
  [
    316,
    "attributes",
    "model/attributes/defaults",
    "Defaults",
    {}
  ],
  [
    317,
    "attributes",
    "model/attributes/fillable-fields",
    "Fillable Fields",
    {}
  ],
  [
    318,
    "attributes",
    "model/attributes/guarded-fields",
    "Guarded Fields",
    {}
  ],
  [
    319,
    "attributes",
    "model/attributes/nested-paths",
    "Nested Paths",
    {}
  ],
  [
    320,
    "attributes",
    "model/attributes/getters-and-setters",
    "Getters and Setters",
    {}
  ],
  [
    321,
    "attributes",
    "model/attributes/immutable-fields",
    "Immutable Fields",
    {}
  ],
  [
    322,
    "attributes",
    "model/attributes/safe-assignment",
    "Safe Assignment",
    {}
  ],
  [
    323,
    "attributes",
    "model/attributes/mass-assignment-errors",
    "Mass-Assignment Errors",
    {}
  ],
  [
    324,
    "casts-protection",
    "model/casts/cast-overview",
    "Cast Overview",
    {}
  ],
  [
    325,
    "casts-protection",
    "model/casts/built-in-casts",
    "Built-In Casts",
    {}
  ],
  [
    326,
    "casts-protection",
    "model/casts/custom-casts",
    "Custom Casts",
    {}
  ],
  [
    327,
    "casts-protection",
    "model/casts/null-and-missing-values",
    "Null and Missing Values",
    {}
  ],
  [
    328,
    "casts-protection",
    "model/casts/cast-serialization",
    "Cast Serialization",
    {}
  ],
  [
    329,
    "casts-protection",
    "model/casts/encrypted-fields",
    "Encrypted Fields",
    {}
  ],
  [
    330,
    "casts-protection",
    "model/casts/deterministic-protection-and-blind-indexes",
    "Deterministic Protection and Blind Indexes",
    {}
  ],
  [
    331,
    "casts-protection",
    "model/casts/key-ids-and-rotation",
    "Key IDs and Rotation",
    {}
  ],
  [
    332,
    "casts-protection",
    "model/casts/tenant-separated-protection",
    "Tenant-Separated Protection",
    {}
  ],
  [
    333,
    "casts-protection",
    "model/casts/protected-field-query-limitations",
    "Protected-Field Query Limitations",
    {}
  ],
  [
    334,
    "builder",
    "builder",
    "QueryBuilder Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    335,
    "builder",
    "builder/builder-immutability-and-cloning",
    "Builder Immutability and Cloning",
    {}
  ],
  [
    336,
    "builder",
    "builder/filters-and-nested-groups",
    "Filters and Nested Groups",
    {}
  ],
  [
    337,
    "builder",
    "builder/projection-and-sorting",
    "Projection and Sorting",
    {}
  ],
  [
    338,
    "builder",
    "builder/pagination",
    "Pagination",
    {}
  ],
  [
    339,
    "builder",
    "builder/cursor-pagination",
    "Cursor Pagination",
    {}
  ],
  [
    340,
    "builder",
    "builder/chunking-and-streaming",
    "Chunking and Streaming",
    {}
  ],
  [
    341,
    "builder",
    "builder/aggregation-from-the-builder",
    "Aggregation from the Builder",
    {}
  ],
  [
    342,
    "builder",
    "builder/terminal-operations",
    "Terminal Operations",
    {}
  ],
  [
    343,
    "builder",
    "builder/explain-and-query-budgets",
    "Explain and Query Budgets",
    {}
  ],
  [
    344,
    "builder",
    "builder/required-indexes",
    "Required Indexes",
    {}
  ],
  [
    345,
    "builder",
    "builder/collection-scan-policy",
    "Collection-Scan Policy",
    {}
  ],
  [
    346,
    "builder",
    "builder/query-caching",
    "Query Caching",
    {}
  ],
  [
    347,
    "builder",
    "builder/builder-diagnostics",
    "Builder Diagnostics",
    {}
  ],
  [
    348,
    "query-ast",
    "builder/ast/query-ast",
    "Query AST",
    {}
  ],
  [
    349,
    "query-ast",
    "builder/ast/security-predicates",
    "Security Predicates",
    {}
  ],
  [
    350,
    "query-ast",
    "builder/ast/application-predicates",
    "Application Predicates",
    {}
  ],
  [
    351,
    "query-ast",
    "builder/ast/query-compilation",
    "Query Compilation",
    {}
  ],
  [
    352,
    "query-ast",
    "builder/ast/query-fingerprints",
    "Query Fingerprints",
    {}
  ],
  [
    353,
    "query-ast",
    "builder/ast/specifications",
    "Specifications",
    {}
  ],
  [
    354,
    "query-ast",
    "builder/ast/specification-composition",
    "Specification Composition",
    {}
  ],
  [
    355,
    "query-ast",
    "builder/ast/reusable-domain-queries",
    "Reusable Domain Queries",
    {}
  ],
  [
    356,
    "query-ast",
    "builder/ast/policy-and-index-metadata",
    "Policy and Index Metadata",
    {}
  ],
  [
    357,
    "scopes-macros",
    "builder/scopes/local-scopes",
    "Local Scopes",
    {}
  ],
  [
    358,
    "scopes-macros",
    "builder/scopes/global-scopes",
    "Global Scopes",
    {}
  ],
  [
    359,
    "scopes-macros",
    "builder/scopes/tenant-scopes",
    "Tenant Scopes",
    {}
  ],
  [
    360,
    "scopes-macros",
    "builder/scopes/soft-delete-scope",
    "Soft-Delete Scope",
    {}
  ],
  [
    361,
    "scopes-macros",
    "builder/scopes/scope-contracts",
    "Scope Contracts",
    {}
  ],
  [
    362,
    "scopes-macros",
    "builder/scopes/query-macros",
    "Query Macros",
    {}
  ],
  [
    363,
    "scopes-macros",
    "builder/scopes/extension-freezing",
    "Extension Freezing",
    {}
  ],
  [
    364,
    "scopes-macros",
    "builder/scopes/scope-testing",
    "Scope Testing",
    {}
  ],
  [
    365,
    "write-plans",
    "model/write-plans/write-plan-overview",
    "WritePlan Overview",
    {}
  ],
  [
    366,
    "write-plans",
    "model/write-plans/set-unset-and-rename",
    "Set, Unset, and Rename",
    {}
  ],
  [
    367,
    "write-plans",
    "model/write-plans/increment-and-decrement",
    "Increment and Decrement",
    {}
  ],
  [
    368,
    "write-plans",
    "model/write-plans/array-mutations",
    "Array Mutations",
    {}
  ],
  [
    369,
    "write-plans",
    "model/write-plans/pipeline-updates",
    "Pipeline Updates",
    {}
  ],
  [
    370,
    "write-plans",
    "model/write-plans/conflict-detection",
    "Conflict Detection",
    {}
  ],
  [
    371,
    "write-plans",
    "model/write-plans/upsert-planning",
    "Upsert Planning",
    {}
  ],
  [
    372,
    "write-plans",
    "model/write-plans/expected-match-counts",
    "Expected Match Counts",
    {}
  ],
  [
    373,
    "write-plans",
    "model/write-plans/write-plan-inspection",
    "Write Plan Inspection",
    {}
  ],
  [
    374,
    "relations",
    "relations/relation-overview",
    "Relation Overview",
    {}
  ],
  [
    375,
    "relations",
    "relations/belongs-to",
    "`belongsTo`",
    {}
  ],
  [
    376,
    "relations",
    "relations/has-one",
    "`hasOne`",
    {}
  ],
  [
    377,
    "relations",
    "relations/has-many",
    "`hasMany`",
    {}
  ],
  [
    378,
    "relations",
    "relations/belongs-to-many",
    "`belongsToMany`",
    {}
  ],
  [
    379,
    "relations",
    "relations/through-relations",
    "Through Relations",
    {}
  ],
  [
    380,
    "relations",
    "relations/polymorphic-relations",
    "Polymorphic Relations",
    {}
  ],
  [
    381,
    "relations",
    "relations/relation-definitions",
    "Relation Definitions",
    {}
  ],
  [
    382,
    "relations",
    "relations/eager-loading",
    "Eager Loading",
    {}
  ],
  [
    383,
    "relations",
    "relations/nested-loading",
    "Nested Loading",
    {}
  ],
  [
    384,
    "relations",
    "relations/load-missing",
    "`loadMissing`",
    {}
  ],
  [
    385,
    "relations",
    "relations/relation-counts-and-existence",
    "Relation Counts and Existence",
    {}
  ],
  [
    386,
    "relations",
    "relations/request-scoped-relation-batching",
    "Request-Scoped Relation Batching",
    {}
  ],
  [
    387,
    "relations",
    "relations/n-1-diagnostics",
    "N+1 Diagnostics",
    {}
  ],
  [
    388,
    "relations",
    "relations/relation-index-design",
    "Relation Index Design",
    {}
  ],
  [
    389,
    "relations",
    "relations/tenant-safe-relations",
    "Tenant-Safe Relations",
    {}
  ],
  [
    390,
    "validator",
    "validator",
    "RawMongo Validator",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    391,
    "validator",
    "validator/model-validation-lifecycle",
    "Model Validation Lifecycle",
    {}
  ],
  [
    392,
    "validator",
    "validator/validation-rules",
    "Validation Rules",
    {}
  ],
  [
    393,
    "validator",
    "validator/validation-errors",
    "Validation Errors",
    {}
  ],
  [
    394,
    "validator",
    "validator/validation-strategies",
    "Validation Strategies",
    {}
  ],
  [
    395,
    "validator",
    "validator/raw-node-validator-adapter",
    "RawNode Validator Adapter",
    {}
  ],
  [
    396,
    "validator",
    "validator/native-first-validation-semantics",
    "Native-First Validation Semantics",
    {}
  ],
  [
    397,
    "validator",
    "validator/async-validation",
    "Async Validation",
    {}
  ],
  [
    398,
    "validator",
    "validator/validation-in-bulk-operations",
    "Validation in Bulk Operations",
    {}
  ],
  [
    399,
    "validator",
    "validator/validation-testing",
    "Validation Testing",
    {}
  ],
  [
    400,
    "repositories",
    "repositories/repository-pattern",
    "Repository Pattern",
    {}
  ],
  [
    401,
    "repositories",
    "repositories/mongo-repository",
    "MongoRepository",
    {}
  ],
  [
    402,
    "repositories",
    "repositories/tenant-mongo-repository",
    "TenantMongoRepository",
    {}
  ],
  [
    403,
    "repositories",
    "repositories/specifications-in-repositories",
    "Specifications in Repositories",
    {}
  ],
  [
    404,
    "repositories",
    "repositories/transactions-in-repositories",
    "Transactions in Repositories",
    {}
  ],
  [
    405,
    "repositories",
    "repositories/repository-testing",
    "Repository Testing",
    {}
  ],
  [
    406,
    "factories",
    "factories/model-factory",
    "ModelFactory",
    {}
  ],
  [
    407,
    "factories",
    "factories/factory-registry",
    "Factory Registry",
    {}
  ],
  [
    408,
    "factories",
    "factories/states-and-sequences",
    "States and Sequences",
    {}
  ],
  [
    409,
    "factories",
    "factories/relationships-in-factories",
    "Relationships in Factories",
    {}
  ],
  [
    410,
    "factories",
    "factories/deterministic-data",
    "Deterministic Data",
    {}
  ],
  [
    411,
    "factories",
    "factories/faker-integration",
    "Faker Integration",
    {}
  ],
  [
    412,
    "factories",
    "factories/factory-testing",
    "Factory Testing",
    {}
  ],
  [
    413,
    "query-cache",
    "cache/query-cache-architecture",
    "Query Cache Architecture",
    {}
  ],
  [
    414,
    "query-cache",
    "cache/cache-keys-and-fingerprints",
    "Cache Keys and Fingerprints",
    {}
  ],
  [
    415,
    "query-cache",
    "cache/ttl-and-stale-data",
    "TTL and Stale Data",
    {}
  ],
  [
    416,
    "query-cache",
    "cache/negative-caching",
    "Negative Caching",
    {}
  ],
  [
    417,
    "query-cache",
    "cache/cache-tags-and-generations",
    "Cache Tags and Generations",
    {}
  ],
  [
    418,
    "query-cache",
    "cache/transaction-aware-invalidation",
    "Transaction-Aware Invalidation",
    {}
  ],
  [
    419,
    "query-cache",
    "cache/cache-failure-policy",
    "Cache Failure Policy",
    {}
  ],
  [
    420,
    "query-cache",
    "cache/cache-diagnostics",
    "Cache Diagnostics",
    {}
  ],
  [
    421,
    "query-cache",
    "cache/cache-testing",
    "Cache Testing",
    {}
  ],
  [
    422,
    "tenancy",
    "tenancy/tenant-manager-and-context",
    "Tenant Manager and Context",
    {}
  ],
  [
    423,
    "tenancy",
    "tenancy/tenant-resolution",
    "Tenant Resolution",
    {}
  ],
  [
    424,
    "tenancy",
    "tenancy/tenant-scoped-models",
    "Tenant-Scoped Models",
    {}
  ],
  [
    425,
    "tenancy",
    "tenancy/tenant-scoped-queries",
    "Tenant-Scoped Queries",
    {}
  ],
  [
    426,
    "tenancy",
    "tenancy/tenant-safe-identity-filters",
    "Tenant-Safe Identity Filters",
    {}
  ],
  [
    427,
    "tenancy",
    "tenancy/database-per-tenant-connections",
    "Database-per-Tenant Connections",
    {}
  ],
  [
    428,
    "tenancy",
    "tenancy/tenant-bypass-capability",
    "Tenant Bypass Capability",
    {}
  ],
  [
    429,
    "tenancy",
    "tenancy/cross-tenant-protection",
    "Cross-Tenant Protection",
    {}
  ],
  [
    430,
    "tenancy",
    "tenancy/tenant-testing",
    "Tenant Testing",
    {}
  ],
  [
    431,
    "connections-types",
    "connections/raw-mongo-manager",
    "RawMongoManager",
    {}
  ],
  [
    432,
    "connections-types",
    "connections/named-connections",
    "Named Connections",
    {}
  ],
  [
    433,
    "connections-types",
    "connections/request-scoped-connection-selection",
    "Request-Scoped Connection Selection",
    {}
  ],
  [
    434,
    "connections-types",
    "connections/external-vs-owned-clients",
    "External vs Owned Clients",
    {}
  ],
  [
    435,
    "connections-types",
    "connections/model-connection-resolution",
    "Model Connection Resolution",
    {}
  ],
  [
    436,
    "connections-types",
    "connections/type-generator",
    "Type Generator",
    {}
  ],
  [
    437,
    "connections-types",
    "connections/generated-model-attributes",
    "Generated Model Attributes",
    {}
  ],
  [
    438,
    "connections-types",
    "connections/projection-and-relation-types",
    "Projection and Relation Types",
    {}
  ],
  [
    439,
    "schema",
    "schema-migrations",
    "Schema, Migrations & Deployment Evolution",
    {
      "pageType": "migration",
      "badge": "Evolution",
      "badgeTone": "warning",
      "index": true
    }
  ],
  [
    440,
    "schema-terminology",
    "schema/terminology/three-meanings-of-schema",
    "Three Meanings of Schema",
    {}
  ],
  [
    441,
    "schema-terminology",
    "schema/terminology/model-field-schema",
    "Model Field Schema",
    {}
  ],
  [
    442,
    "schema-terminology",
    "schema/terminology/mongo-db-collection-validator",
    "MongoDB Collection Validator",
    {}
  ],
  [
    443,
    "schema-terminology",
    "schema/terminology/desired-state-schema",
    "Desired-State Schema",
    {}
  ],
  [
    444,
    "schema",
    "schema",
    "Schema Facade",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    445,
    "schema",
    "schema/schema-manager",
    "SchemaManager",
    {}
  ],
  [
    446,
    "schema",
    "schema/blueprint",
    "Blueprint",
    {}
  ],
  [
    447,
    "schema",
    "schema/collections",
    "Collections",
    {}
  ],
  [
    448,
    "schema",
    "schema/indexes",
    "Indexes",
    {}
  ],
  [
    449,
    "schema",
    "schema/validators",
    "Validators",
    {}
  ],
  [
    450,
    "schema",
    "schema/collection-options",
    "Collection Options",
    {}
  ],
  [
    451,
    "schema",
    "schema/time-series-and-capped-collections",
    "Time-Series and Capped Collections",
    {}
  ],
  [
    452,
    "schema",
    "schema/views-and-renames",
    "Views and Renames",
    {}
  ],
  [
    453,
    "schema",
    "schema/inspect-current-state",
    "Inspect Current State",
    {}
  ],
  [
    454,
    "schema",
    "schema/diff-desired-and-actual-state",
    "Diff Desired and Actual State",
    {}
  ],
  [
    455,
    "schema",
    "schema/synchronize-safely",
    "Synchronize Safely",
    {}
  ],
  [
    456,
    "schema",
    "schema/destructive-changes",
    "Destructive Changes",
    {}
  ],
  [
    457,
    "schema-definitions",
    "schema/definitions/raw-mongo-schema-definition",
    "RawMongoSchemaDefinition",
    {}
  ],
  [
    458,
    "schema-definitions",
    "schema/definitions/schema-loader",
    "SchemaLoader",
    {}
  ],
  [
    459,
    "schema-definitions",
    "schema/definitions/definition-discovery",
    "Definition Discovery",
    {}
  ],
  [
    460,
    "schema-definitions",
    "schema/definitions/definition-limits-and-path-safety",
    "Definition Limits and Path Safety",
    {}
  ],
  [
    461,
    "schema-definitions",
    "schema/definitions/schema-synchronizer",
    "SchemaSynchronizer",
    {}
  ],
  [
    462,
    "schema-definitions",
    "schema/definitions/schema-validation",
    "Schema Validation",
    {}
  ],
  [
    463,
    "migrator",
    "migrator",
    "Migrator Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    464,
    "migrator",
    "migrator/migration-discovery",
    "Migration Discovery",
    {}
  ],
  [
    465,
    "migrator",
    "migrator/migration-files",
    "Migration Files",
    {}
  ],
  [
    466,
    "migrator",
    "migrator/up-and-down",
    "`up` and `down`",
    {}
  ],
  [
    467,
    "migrator",
    "migrator/applied-migration-records",
    "Applied Migration Records",
    {}
  ],
  [
    468,
    "migrator",
    "migrator/batches",
    "Batches",
    {}
  ],
  [
    469,
    "migrator",
    "migrator/rollback-reset-and-refresh",
    "Rollback, Reset, and Refresh",
    {}
  ],
  [
    470,
    "migrator",
    "migrator/checksums-and-integrity",
    "Checksums and Integrity",
    {}
  ],
  [
    471,
    "migrator",
    "migrator/execution-journals",
    "Execution Journals",
    {}
  ],
  [
    472,
    "migrator",
    "migrator/migration-lease",
    "MigrationLease",
    {}
  ],
  [
    473,
    "migrator",
    "migrator/heartbeats-and-fencing",
    "Heartbeats and Fencing",
    {}
  ],
  [
    474,
    "migrator",
    "migrator/stale-lock-takeover",
    "Stale Lock Takeover",
    {}
  ],
  [
    475,
    "migrator",
    "migrator/migration-failure-recovery",
    "Migration Failure Recovery",
    {}
  ],
  [
    476,
    "migrator",
    "migrator/migration-generation",
    "Migration Generation",
    {}
  ],
  [
    477,
    "migrator",
    "migrator/schema-generation",
    "Schema Generation",
    {}
  ],
  [
    478,
    "schema-evolution",
    "schema/evolution/schema-manifest",
    "SchemaManifest",
    {}
  ],
  [
    479,
    "schema-evolution",
    "schema/evolution/manifest-signing-and-diffing",
    "Manifest Signing and Diffing",
    {}
  ],
  [
    480,
    "schema-evolution",
    "schema/evolution/deployment-compatibility-barrier",
    "DeploymentCompatibilityBarrier",
    {}
  ],
  [
    481,
    "schema-evolution",
    "schema/evolution/online-migration-coordinator",
    "OnlineMigrationCoordinator",
    {}
  ],
  [
    482,
    "schema-evolution",
    "schema/evolution/online-migration-phases",
    "Online Migration Phases",
    {}
  ],
  [
    483,
    "schema-evolution",
    "schema/evolution/expand-and-contract",
    "Expand and Contract",
    {}
  ],
  [
    484,
    "schema-evolution",
    "schema/evolution/durable-backfill-job",
    "DurableBackfillJob",
    {}
  ],
  [
    485,
    "schema-evolution",
    "schema/evolution/backfill-checkpoints",
    "Backfill Checkpoints",
    {}
  ],
  [
    486,
    "schema-evolution",
    "schema/evolution/backfill-leases-and-fencing",
    "Backfill Leases and Fencing",
    {}
  ],
  [
    487,
    "schema-evolution",
    "schema/evolution/adaptive-batching",
    "Adaptive Batching",
    {}
  ],
  [
    488,
    "schema-evolution",
    "schema/evolution/pause-resume-and-recover",
    "Pause, Resume, and Recover",
    {}
  ],
  [
    489,
    "schema-evolution",
    "schema/evolution/deployment-validation",
    "Deployment Validation",
    {}
  ],
  [
    490,
    "studio-intro",
    "data-studio",
    "What Data Studio Is",
    {
      "index": true
    }
  ],
  [
    491,
    "studio-intro",
    "data-studio/runtime-vs-studio-boundary",
    "Runtime vs Studio Boundary",
    {}
  ],
  [
    492,
    "studio-intro",
    "data-studio/install-data-studio",
    "Install Data Studio",
    {}
  ],
  [
    493,
    "studio-intro",
    "data-studio/data-studio-manager",
    "DataStudioManager",
    {}
  ],
  [
    494,
    "studio-intro",
    "data-studio/registry-and-discovery",
    "Registry and Discovery",
    {}
  ],
  [
    495,
    "studio-intro",
    "data-studio/read-only-and-mutation-modes",
    "Read-Only and Mutation Modes",
    {}
  ],
  [
    496,
    "studio-intro",
    "data-studio/studio-profiles-and-limits",
    "Studio Profiles and Limits",
    {}
  ],
  [
    497,
    "studio-definitions",
    "data-studio/definitions/data-definition",
    "DataDefinition",
    {}
  ],
  [
    498,
    "studio-definitions",
    "data-studio/definitions/data-variable-contract",
    "DataVariableContract",
    {}
  ],
  [
    499,
    "studio-definitions",
    "data-studio/definitions/data-model-definition",
    "DataModelDefinition",
    {}
  ],
  [
    500,
    "studio-definitions",
    "data-studio/definitions/data-schema-definition",
    "DataSchemaDefinition",
    {}
  ],
  [
    501,
    "studio-definitions",
    "data-studio/definitions/data-relation-definition",
    "DataRelationDefinition",
    {}
  ],
  [
    502,
    "studio-definitions",
    "data-studio/definitions/data-factory-definition",
    "DataFactoryDefinition",
    {}
  ],
  [
    503,
    "studio-definitions",
    "data-studio/definitions/data-seed-definition",
    "DataSeedDefinition",
    {}
  ],
  [
    504,
    "studio-definitions",
    "data-studio/definitions/data-migration-definition",
    "DataMigrationDefinition",
    {}
  ],
  [
    505,
    "studio-definitions",
    "data-studio/definitions/data-query-definition",
    "DataQueryDefinition",
    {}
  ],
  [
    506,
    "studio-definitions",
    "data-studio/definitions/data-projection-definition",
    "DataProjectionDefinition",
    {}
  ],
  [
    507,
    "studio-definitions",
    "data-studio/definitions/data-observer-definition",
    "DataObserverDefinition",
    {}
  ],
  [
    508,
    "studio-definitions",
    "data-studio/definitions/data-backfill-definition",
    "DataBackfillDefinition",
    {}
  ],
  [
    509,
    "studio-definitions",
    "data-studio/definitions/data-story-definition",
    "DataStoryDefinition",
    {}
  ],
  [
    510,
    "studio-compilation",
    "data-studio/compilation/schema-contract-compiler",
    "SchemaContractCompiler",
    {}
  ],
  [
    511,
    "studio-compilation",
    "data-studio/compilation/index-contract-compiler",
    "IndexContractCompiler",
    {}
  ],
  [
    512,
    "studio-compilation",
    "data-studio/compilation/relation-contract-compiler",
    "RelationContractCompiler",
    {}
  ],
  [
    513,
    "studio-compilation",
    "data-studio/compilation/factory-contract-compiler",
    "FactoryContractCompiler",
    {}
  ],
  [
    514,
    "studio-compilation",
    "data-studio/compilation/validator-parity-compiler",
    "ValidatorParityCompiler",
    {}
  ],
  [
    515,
    "studio-compilation",
    "data-studio/compilation/data-model-compiler",
    "DataModelCompiler",
    {}
  ],
  [
    516,
    "studio-compilation",
    "data-studio/compilation/data-manifest-compiler",
    "DataManifestCompiler",
    {}
  ],
  [
    517,
    "studio-compilation",
    "data-studio/compilation/data-manifest-manager",
    "DataManifestManager",
    {}
  ],
  [
    518,
    "studio-compilation",
    "data-studio/compilation/manifest-validation",
    "Manifest Validation",
    {}
  ],
  [
    519,
    "studio-compilation",
    "data-studio/compilation/manifest-fingerprints-and-diffing",
    "Manifest Fingerprints and Diffing",
    {}
  ],
  [
    520,
    "studio-analysis",
    "data-studio/analysis/dependency-graph",
    "Dependency Graph",
    {}
  ],
  [
    521,
    "studio-analysis",
    "data-studio/analysis/relation-graph-analysis",
    "Relation Graph Analysis",
    {}
  ],
  [
    522,
    "studio-analysis",
    "data-studio/analysis/index-coverage",
    "Index Coverage",
    {}
  ],
  [
    523,
    "studio-analysis",
    "data-studio/analysis/model-schema-parity",
    "Model/Schema Parity",
    {}
  ],
  [
    524,
    "studio-analysis",
    "data-studio/analysis/schema-drift",
    "Schema Drift",
    {}
  ],
  [
    525,
    "studio-analysis",
    "data-studio/analysis/query-plan-analysis",
    "Query Plan Analysis",
    {}
  ],
  [
    526,
    "studio-analysis",
    "data-studio/analysis/query-plan-policy",
    "Query Plan Policy",
    {}
  ],
  [
    527,
    "studio-analysis",
    "data-studio/analysis/query-guard",
    "Query Guard",
    {}
  ],
  [
    528,
    "studio-analysis",
    "data-studio/analysis/slow-query-inspection",
    "Slow Query Inspection",
    {}
  ],
  [
    529,
    "studio-analysis",
    "data-studio/analysis/query-benchmarking",
    "Query Benchmarking",
    {}
  ],
  [
    530,
    "studio-analysis",
    "data-studio/analysis/seed-safety",
    "Seed Safety",
    {}
  ],
  [
    531,
    "studio-analysis",
    "data-studio/analysis/model-runtime-diagnostics",
    "Model Runtime Diagnostics",
    {}
  ],
  [
    532,
    "studio-design",
    "data-studio/design/model-contracts",
    "Model Contracts",
    {}
  ],
  [
    533,
    "studio-design",
    "data-studio/design/relation-contracts",
    "Relation Contracts",
    {}
  ],
  [
    534,
    "studio-design",
    "data-studio/design/schema-plans",
    "Schema Plans",
    {}
  ],
  [
    535,
    "studio-design",
    "data-studio/design/index-plans",
    "Index Plans",
    {}
  ],
  [
    536,
    "studio-design",
    "data-studio/design/factory-registry",
    "Factory Registry",
    {}
  ],
  [
    537,
    "studio-design",
    "data-studio/design/factory-preview",
    "Factory Preview",
    {}
  ],
  [
    538,
    "studio-design",
    "data-studio/design/seed-plans",
    "Seed Plans",
    {}
  ],
  [
    539,
    "studio-design",
    "data-studio/design/seed-execution-journal",
    "Seed Execution Journal",
    {}
  ],
  [
    540,
    "studio-design",
    "data-studio/design/stories",
    "Stories",
    {}
  ],
  [
    541,
    "studio-design",
    "data-studio/design/scenarios",
    "Scenarios",
    {}
  ],
  [
    542,
    "studio-design",
    "data-studio/design/snapshots",
    "Snapshots",
    {}
  ],
  [
    543,
    "studio-design",
    "data-studio/design/data-generators",
    "Data Generators",
    {}
  ],
  [
    544,
    "studio-operations",
    "data-studio/operations/migration-safety-classification",
    "Migration Safety Classification",
    {}
  ],
  [
    545,
    "studio-operations",
    "data-studio/operations/migration-plans",
    "Migration Plans",
    {}
  ],
  [
    546,
    "studio-operations",
    "data-studio/operations/backfill-coordination",
    "Backfill Coordination",
    {}
  ],
  [
    547,
    "studio-operations",
    "data-studio/operations/migration-verification",
    "Migration Verification",
    {}
  ],
  [
    548,
    "studio-operations",
    "data-studio/operations/cache-manifest-and-diagnostics",
    "Cache Manifest and Diagnostics",
    {}
  ],
  [
    549,
    "studio-operations",
    "data-studio/operations/query-cache-diagnostics",
    "Query Cache Diagnostics",
    {}
  ],
  [
    550,
    "studio-operations",
    "data-studio/operations/outbox-diagnostics",
    "Outbox Diagnostics",
    {}
  ],
  [
    551,
    "studio-operations",
    "data-studio/operations/event-projection",
    "Event Projection",
    {}
  ],
  [
    552,
    "studio-operations",
    "data-studio/operations/schema-apply-guard",
    "Schema Apply Guard",
    {}
  ],
  [
    553,
    "studio-operations",
    "data-studio/operations/collection-and-index-inspection",
    "Collection and Index Inspection",
    {}
  ],
  [
    554,
    "studio-server",
    "data-studio/server/data-studio-server",
    "DataStudioServer",
    {}
  ],
  [
    555,
    "studio-server",
    "data-studio/server/local-only-binding",
    "Local-Only Binding",
    {}
  ],
  [
    556,
    "studio-server",
    "data-studio/server/token-authentication",
    "Token Authentication",
    {}
  ],
  [
    557,
    "studio-server",
    "data-studio/server/security-headers",
    "Security Headers",
    {}
  ],
  [
    558,
    "studio-server",
    "data-studio/server/read-only-mode",
    "Read-Only Mode",
    {}
  ],
  [
    559,
    "studio-server",
    "data-studio/server/mutation-authorization",
    "Mutation Authorization",
    {}
  ],
  [
    560,
    "studio-server",
    "data-studio/server/studio-api-endpoints",
    "Studio API Endpoints",
    {}
  ],
  [
    561,
    "studio-server",
    "data-studio/server/studio-shutdown",
    "Studio Shutdown",
    {}
  ],
  [
    562,
    "studio-cli",
    "data-studio/cli/generators",
    "Generators",
    {}
  ],
  [
    563,
    "studio-cli",
    "data-studio/cli/models-and-relations",
    "Models and Relations",
    {}
  ],
  [
    564,
    "studio-cli",
    "data-studio/cli/schemas-and-indexes",
    "Schemas and Indexes",
    {}
  ],
  [
    565,
    "studio-cli",
    "data-studio/cli/migrations",
    "Migrations",
    {}
  ],
  [
    566,
    "studio-cli",
    "data-studio/cli/factories-and-seeds",
    "Factories and Seeds",
    {}
  ],
  [
    567,
    "studio-cli",
    "data-studio/cli/queries",
    "Queries",
    {}
  ],
  [
    568,
    "studio-cli",
    "data-studio/cli/cache-and-events",
    "Cache and Events",
    {}
  ],
  [
    569,
    "studio-cli",
    "data-studio/cli/manifests-and-testing",
    "Manifests and Testing",
    {}
  ],
  [
    570,
    "studio-cli",
    "data-studio/cli/operations-and-studio",
    "Operations and Studio",
    {}
  ],
  [
    571,
    "studio-cli",
    "data-studio/cli/command-safety-apply-and-reasons",
    "Command Safety, `--apply`, and Reasons",
    {}
  ],
  [
    572,
    "production-profiles",
    "production",
    "Production & Enterprise Operations",
    {
      "pageType": "operation",
      "badge": "Production",
      "badgeTone": "danger",
      "index": true
    }
  ],
  [
    573,
    "production-profiles",
    "production/profiles",
    "Profiles Overview",
    {
      "index": true
    }
  ],
  [
    574,
    "production-profiles",
    "production/profiles/compat",
    "`compat`",
    {}
  ],
  [
    575,
    "production-profiles",
    "production/profiles/enterprise",
    "`enterprise`",
    {}
  ],
  [
    576,
    "production-profiles",
    "production/profiles/production",
    "`production`",
    {}
  ],
  [
    577,
    "production-profiles",
    "production/profiles/strict",
    "`strict`",
    {}
  ],
  [
    578,
    "production-profiles",
    "production/profiles/profile-comparison",
    "Profile Comparison",
    {}
  ],
  [
    579,
    "production-profiles",
    "production/profiles/overriding-profile-values",
    "Overriding Profile Values",
    {}
  ],
  [
    580,
    "production-profiles",
    "production/profiles/profile-migration-strategy",
    "Profile Migration Strategy",
    {}
  ],
  [
    581,
    "production-topology",
    "production/topology/standalone-deployment",
    "Standalone Deployment",
    {}
  ],
  [
    582,
    "production-topology",
    "production/topology/replica-set-deployment",
    "Replica Set Deployment",
    {}
  ],
  [
    583,
    "production-topology",
    "production/topology/sharded-deployment",
    "Sharded Deployment",
    {}
  ],
  [
    584,
    "production-topology",
    "production/topology/load-balanced-deployment",
    "Load-Balanced Deployment",
    {}
  ],
  [
    585,
    "production-topology",
    "production/topology/feature-capability-matrix",
    "Feature Capability Matrix",
    {}
  ],
  [
    586,
    "production-topology",
    "production/topology/read-preference",
    "Read Preference",
    {}
  ],
  [
    587,
    "production-topology",
    "production/topology/read-concern",
    "Read Concern",
    {}
  ],
  [
    588,
    "production-topology",
    "production/topology/write-concern",
    "Write Concern",
    {}
  ],
  [
    589,
    "production-topology",
    "production/topology/retryable-reads-and-writes",
    "Retryable Reads and Writes",
    {}
  ],
  [
    590,
    "production-topology",
    "production/topology/transaction-requirements",
    "Transaction Requirements",
    {}
  ],
  [
    591,
    "production-topology",
    "production/topology/change-stream-requirements",
    "Change Stream Requirements",
    {}
  ],
  [
    592,
    "production-capacity",
    "production/capacity/pool-sizing",
    "Pool Sizing",
    {}
  ],
  [
    593,
    "production-capacity",
    "production/capacity/max-connecting",
    "`maxConnecting`",
    {}
  ],
  [
    594,
    "production-capacity",
    "production/capacity/wait-queue-capacity",
    "Wait Queue Capacity",
    {}
  ],
  [
    595,
    "production-capacity",
    "production/capacity/connection-idle-policy",
    "Connection Idle Policy",
    {}
  ],
  [
    596,
    "production-capacity",
    "production/capacity/in-flight-request-limits",
    "In-Flight Request Limits",
    {}
  ],
  [
    597,
    "production-capacity",
    "production/capacity/client-and-pool-memory-budgets",
    "Client and Pool Memory Budgets",
    {}
  ],
  [
    598,
    "production-capacity",
    "production/capacity/inbound-frame-admission",
    "Inbound Frame Admission",
    {}
  ],
  [
    599,
    "production-capacity",
    "production/capacity/outbound-backpressure",
    "Outbound Backpressure",
    {}
  ],
  [
    600,
    "production-capacity",
    "production/capacity/cursor-memory-limits",
    "Cursor Memory Limits",
    {}
  ],
  [
    601,
    "production-capacity",
    "production/capacity/grid-fs-concurrency",
    "GridFS Concurrency",
    {}
  ],
  [
    602,
    "production-capacity",
    "production/capacity/timeouts-and-deadlines",
    "Timeouts and Deadlines",
    {}
  ],
  [
    603,
    "production-capacity",
    "production/capacity/cancellation-policy",
    "Cancellation Policy",
    {}
  ],
  [
    604,
    "production-capacity",
    "production/capacity/retry-policy",
    "Retry Policy",
    {}
  ],
  [
    605,
    "production-capacity",
    "production/capacity/unknown-outcomes",
    "Unknown Outcomes",
    {}
  ],
  [
    606,
    "production-security",
    "production/security/credential-storage",
    "Credential Storage",
    {}
  ],
  [
    607,
    "production-security",
    "production/security/authentication-mechanism-selection",
    "Authentication Mechanism Selection",
    {}
  ],
  [
    608,
    "production-security",
    "production/security/tls-policy",
    "TLS Policy",
    {}
  ],
  [
    609,
    "production-security",
    "production/security/credential-rotation",
    "Credential Rotation",
    {}
  ],
  [
    610,
    "production-security",
    "production/security/tls-context-rotation",
    "TLS Context Rotation",
    {}
  ],
  [
    611,
    "production-security",
    "production/security/uri-and-command-redaction",
    "URI and Command Redaction",
    {}
  ],
  [
    612,
    "production-security",
    "production/security/field-protection",
    "Field Protection",
    {}
  ],
  [
    613,
    "production-security",
    "production/security/tenant-isolation",
    "Tenant Isolation",
    {}
  ],
  [
    614,
    "production-security",
    "production/security/destructive-intent",
    "Destructive Intent",
    {}
  ],
  [
    615,
    "production-security",
    "production/security/studio-security",
    "Studio Security",
    {}
  ],
  [
    616,
    "production-security",
    "production/security/audit-integrity",
    "Audit Integrity",
    {}
  ],
  [
    617,
    "production-observability",
    "production/observability/raw-mongo-metrics",
    "RawMongoMetrics",
    {}
  ],
  [
    618,
    "production-observability",
    "production/observability/metric-cardinality-limits",
    "Metric Cardinality Limits",
    {}
  ],
  [
    619,
    "production-observability",
    "production/observability/prometheus-output",
    "Prometheus Output",
    {}
  ],
  [
    620,
    "production-observability",
    "production/observability/raw-mongo-tracer",
    "RawMongoTracer",
    {}
  ],
  [
    621,
    "production-observability",
    "production/observability/spans-and-operation-phases",
    "Spans and Operation Phases",
    {}
  ],
  [
    622,
    "production-observability",
    "production/observability/raw-mongo-flight-recorder",
    "RawMongoFlightRecorder",
    {}
  ],
  [
    623,
    "production-observability",
    "production/observability/slow-commands",
    "Slow Commands",
    {}
  ],
  [
    624,
    "production-observability",
    "production/observability/command-events",
    "Command Events",
    {}
  ],
  [
    625,
    "production-observability",
    "production/observability/pool-and-topology-events",
    "Pool and Topology Events",
    {}
  ],
  [
    626,
    "production-observability",
    "production/observability/health-and-diagnostics",
    "Health and Diagnostics",
    {}
  ],
  [
    627,
    "production-observability",
    "production/observability/liveness",
    "Liveness",
    {}
  ],
  [
    628,
    "production-observability",
    "production/observability/readiness",
    "Readiness",
    {}
  ],
  [
    629,
    "production-observability",
    "production/observability/deep-health-checks",
    "Deep Health Checks",
    {}
  ],
  [
    630,
    "production-observability",
    "production/observability/production-dashboards",
    "Production Dashboards",
    {}
  ],
  [
    631,
    "production-lifecycle",
    "production/lifecycle/startup-sequence",
    "Startup Sequence",
    {}
  ],
  [
    632,
    "production-lifecycle",
    "production/lifecycle/eager-vs-lazy-connection",
    "Eager vs Lazy Connection",
    {}
  ],
  [
    633,
    "production-lifecycle",
    "production/lifecycle/readiness-gates",
    "Readiness Gates",
    {}
  ],
  [
    634,
    "production-lifecycle",
    "production/lifecycle/graceful-shutdown",
    "Graceful Shutdown",
    {}
  ],
  [
    635,
    "production-lifecycle",
    "production/lifecycle/draining-pools-and-cursors",
    "Draining Pools and Cursors",
    {}
  ],
  [
    636,
    "production-lifecycle",
    "production/lifecycle/schema-manifest-gate",
    "Schema Manifest Gate",
    {}
  ],
  [
    637,
    "production-lifecycle",
    "production/lifecycle/online-migration-deployment",
    "Online Migration Deployment",
    {}
  ],
  [
    638,
    "production-lifecycle",
    "production/lifecycle/backfill-deployment",
    "Backfill Deployment",
    {}
  ],
  [
    639,
    "production-lifecycle",
    "production/lifecycle/rolling-upgrade-compatibility",
    "Rolling Upgrade Compatibility",
    {}
  ],
  [
    640,
    "production-lifecycle",
    "production/lifecycle/release-validation",
    "Release Validation",
    {}
  ],
  [
    641,
    "production-lifecycle",
    "production/lifecycle/compatibility-surface-checks",
    "Compatibility Surface Checks",
    {}
  ],
  [
    642,
    "production-lifecycle",
    "production/lifecycle/zero-dependency-check",
    "Zero-Dependency Check",
    {}
  ],
  [
    643,
    "production-lifecycle",
    "production/lifecycle/package-consumer-check",
    "Package Consumer Check",
    {}
  ],
  [
    644,
    "production-lifecycle",
    "production/lifecycle/type-declaration-check",
    "Type Declaration Check",
    {}
  ],
  [
    645,
    "production-lifecycle",
    "production/lifecycle/benchmark-gate",
    "Benchmark Gate",
    {}
  ],
  [
    646,
    "production-failure",
    "production/failure-recovery/network-failure-before-write",
    "Network Failure before Write",
    {}
  ],
  [
    647,
    "production-failure",
    "production/failure-recovery/network-failure-after-write",
    "Network Failure after Write",
    {}
  ],
  [
    648,
    "production-failure",
    "production/failure-recovery/primary-stepdown",
    "Primary Stepdown",
    {}
  ],
  [
    649,
    "production-failure",
    "production/failure-recovery/pool-clear-during-checkout",
    "Pool Clear during Checkout",
    {}
  ],
  [
    650,
    "production-failure",
    "production/failure-recovery/selection-timeout",
    "Selection Timeout",
    {}
  ],
  [
    651,
    "production-failure",
    "production/failure-recovery/checkout-timeout",
    "Checkout Timeout",
    {}
  ],
  [
    652,
    "production-failure",
    "production/failure-recovery/transaction-commit-ambiguity",
    "Transaction Commit Ambiguity",
    {}
  ],
  [
    653,
    "production-failure",
    "production/failure-recovery/post-commit-failure",
    "Post-Commit Failure",
    {}
  ],
  [
    654,
    "production-failure",
    "production/failure-recovery/change-stream-resume-failure",
    "Change Stream Resume Failure",
    {}
  ],
  [
    655,
    "production-failure",
    "production/failure-recovery/cursor-failure-during-get-more",
    "Cursor Failure during `getMore`",
    {}
  ],
  [
    656,
    "production-failure",
    "production/failure-recovery/grid-fs-interrupted-upload",
    "GridFS Interrupted Upload",
    {}
  ],
  [
    657,
    "production-failure",
    "production/failure-recovery/migration-lock-loss",
    "Migration Lock Loss",
    {}
  ],
  [
    658,
    "production-failure",
    "production/failure-recovery/stale-fencing-token",
    "Stale Fencing Token",
    {}
  ],
  [
    659,
    "production-failure",
    "production/failure-recovery/backfill-worker-failure",
    "Backfill Worker Failure",
    {}
  ],
  [
    660,
    "production-failure",
    "production/failure-recovery/cache-invalidation-failure",
    "Cache Invalidation Failure",
    {}
  ],
  [
    661,
    "production-failure",
    "production/failure-recovery/audit-and-outbox-failure",
    "Audit and Outbox Failure",
    {}
  ],
  [
    662,
    "production-failure",
    "production/failure-recovery/tenant-context-failure",
    "Tenant Context Failure",
    {}
  ],
  [
    663,
    "production-failure",
    "production/failure-recovery/recovery-decision-matrix",
    "Recovery Decision Matrix",
    {}
  ],
  [
    664,
    "pool",
    "pool",
    "Pool Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    665,
    "pool",
    "pool/pool-lifecycle",
    "Pool Lifecycle",
    {}
  ],
  [
    666,
    "pool",
    "pool/connection-checkout",
    "Connection Checkout",
    {}
  ],
  [
    667,
    "pool",
    "pool/bounded-wait-queues",
    "Bounded Wait Queues",
    {}
  ],
  [
    668,
    "pool",
    "pool/pool-generations",
    "Pool Generations",
    {}
  ],
  [
    669,
    "pool",
    "pool/pool-clearing",
    "Pool Clearing",
    {}
  ],
  [
    670,
    "pool",
    "pool/idle-connection-pruning",
    "Idle Connection Pruning",
    {}
  ],
  [
    671,
    "pool",
    "pool/pool-health-and-metrics",
    "Pool Health and Metrics",
    {}
  ],
  [
    672,
    "pool",
    "pool/pool-shutdown",
    "Pool Shutdown",
    {}
  ],
  [
    673,
    "protocol",
    "protocol",
    "Protocol Overview",
    {
      "index": true,
      "pageType": "module",
      "badge": "Module",
      "badgeTone": "primary"
    }
  ],
  [
    674,
    "protocol",
    "protocol/op-msg",
    "OP_MSG",
    {}
  ],
  [
    675,
    "protocol",
    "protocol/message-headers-and-flags",
    "Message Headers and Flags",
    {}
  ],
  [
    676,
    "protocol",
    "protocol/kind-0-body-sections",
    "Kind 0 Body Sections",
    {}
  ],
  [
    677,
    "protocol",
    "protocol/kind-1-document-sequences",
    "Kind 1 Document Sequences",
    {}
  ],
  [
    678,
    "protocol",
    "protocol/crc-32-c-checksums",
    "CRC-32C Checksums",
    {}
  ],
  [
    679,
    "protocol",
    "protocol/fragmented-frames",
    "Fragmented Frames",
    {}
  ],
  [
    680,
    "protocol",
    "protocol/wire-size-limits",
    "Wire Size Limits",
    {}
  ],
  [
    681,
    "protocol",
    "protocol/segmented-wire-messages",
    "Segmented Wire Messages",
    {}
  ],
  [
    682,
    "protocol",
    "protocol/protocol-errors",
    "Protocol Errors",
    {}
  ],
  [
    683,
    "cookbook-connections",
    "cookbook",
    "RawMongo Cookbook",
    {
      "index": true,
      "pageType": "how-to",
      "badge": "Recipes",
      "badgeTone": "success"
    }
  ],
  [
    684,
    "cookbook-connections",
    "cookbook/connections/connect-with-a-uri",
    "Connect with a URI",
    {}
  ],
  [
    685,
    "cookbook-connections",
    "cookbook/connections/connect-with-host-and-port-configuration",
    "Connect with host and port configuration",
    {}
  ],
  [
    686,
    "cookbook-connections",
    "cookbook/connections/add-a-named-connection",
    "Add a named connection",
    {}
  ],
  [
    687,
    "cookbook-connections",
    "cookbook/connections/select-a-database-per-request",
    "Select a database per request",
    {}
  ],
  [
    688,
    "cookbook-connections",
    "cookbook/connections/configure-a-replica-set",
    "Configure a replica set",
    {}
  ],
  [
    689,
    "cookbook-connections",
    "cookbook/connections/configure-tls",
    "Configure TLS",
    {}
  ],
  [
    690,
    "cookbook-connections",
    "cookbook/connections/rotate-credentials",
    "Rotate credentials",
    {}
  ],
  [
    691,
    "cookbook-connections",
    "cookbook/connections/inspect-connection-health",
    "Inspect connection health",
    {}
  ],
  [
    692,
    "cookbook-driver",
    "cookbook/driver/insert-one-and-many",
    "Insert one and many",
    {}
  ],
  [
    693,
    "cookbook-driver",
    "cookbook/driver/read-one-and-stream-many",
    "Read one and stream many",
    {}
  ],
  [
    694,
    "cookbook-driver",
    "cookbook/driver/update-atomically",
    "Update atomically",
    {}
  ],
  [
    695,
    "cookbook-driver",
    "cookbook/driver/upsert-safely",
    "Upsert safely",
    {}
  ],
  [
    696,
    "cookbook-driver",
    "cookbook/driver/delete-with-destructive-intent",
    "Delete with destructive intent",
    {}
  ],
  [
    697,
    "cookbook-driver",
    "cookbook/driver/paginate-with-a-cursor",
    "Paginate with a cursor",
    {}
  ],
  [
    698,
    "cookbook-driver",
    "cookbook/driver/run-an-aggregation",
    "Run an aggregation",
    {}
  ],
  [
    699,
    "cookbook-driver",
    "cookbook/driver/execute-bulk-writes",
    "Execute bulk writes",
    {}
  ],
  [
    700,
    "cookbook-orm",
    "cookbook/orm/define-a-model",
    "Define a model",
    {}
  ],
  [
    701,
    "cookbook-orm",
    "cookbook/orm/add-casts-and-virtuals",
    "Add casts and virtuals",
    {}
  ],
  [
    702,
    "cookbook-orm",
    "cookbook/orm/protect-mass-assignment",
    "Protect mass assignment",
    {}
  ],
  [
    703,
    "cookbook-orm",
    "cookbook/orm/add-optimistic-concurrency",
    "Add optimistic concurrency",
    {}
  ],
  [
    704,
    "cookbook-orm",
    "cookbook/orm/use-soft-deletes",
    "Use soft deletes",
    {}
  ],
  [
    705,
    "cookbook-orm",
    "cookbook/orm/define-scopes",
    "Define scopes",
    {}
  ],
  [
    706,
    "cookbook-orm",
    "cookbook/orm/create-a-query-specification",
    "Create a query specification",
    {}
  ],
  [
    707,
    "cookbook-orm",
    "cookbook/orm/use-a-write-plan",
    "Use a write plan",
    {}
  ],
  [
    708,
    "cookbook-orm",
    "cookbook/orm/add-encrypted-fields",
    "Add encrypted fields",
    {}
  ],
  [
    709,
    "cookbook-orm",
    "cookbook/orm/generate-types",
    "Generate types",
    {}
  ],
  [
    710,
    "cookbook-relations",
    "cookbook/relations/define-each-relation-type",
    "Define each relation type",
    {}
  ],
  [
    711,
    "cookbook-relations",
    "cookbook/relations/eager-load-nested-relations",
    "Eager-load nested relations",
    {}
  ],
  [
    712,
    "cookbook-relations",
    "cookbook/relations/count-relations",
    "Count relations",
    {}
  ],
  [
    713,
    "cookbook-relations",
    "cookbook/relations/batch-relation-loads",
    "Batch relation loads",
    {}
  ],
  [
    714,
    "cookbook-relations",
    "cookbook/relations/diagnose-n-1-queries",
    "Diagnose N+1 queries",
    {}
  ],
  [
    715,
    "cookbook-relations",
    "cookbook/relations/build-relation-indexes",
    "Build relation indexes",
    {}
  ],
  [
    716,
    "cookbook-validation",
    "cookbook/validation-repositories/add-native-validation",
    "Add native validation",
    {}
  ],
  [
    717,
    "cookbook-validation",
    "cookbook/validation-repositories/use-raw-node-validator",
    "Use RawNode Validator",
    {}
  ],
  [
    718,
    "cookbook-validation",
    "cookbook/validation-repositories/create-a-repository",
    "Create a repository",
    {}
  ],
  [
    719,
    "cookbook-validation",
    "cookbook/validation-repositories/create-a-tenant-repository",
    "Create a tenant repository",
    {}
  ],
  [
    720,
    "cookbook-validation",
    "cookbook/validation-repositories/test-a-specification",
    "Test a specification",
    {}
  ],
  [
    721,
    "cookbook-cache",
    "cookbook/cache/cache-a-model-query",
    "Cache a model query",
    {}
  ],
  [
    722,
    "cookbook-cache",
    "cookbook/cache/add-tags-and-generations",
    "Add tags and generations",
    {}
  ],
  [
    723,
    "cookbook-cache",
    "cookbook/cache/invalidate-after-a-write",
    "Invalidate after a write",
    {}
  ],
  [
    724,
    "cookbook-cache",
    "cookbook/cache/handle-cache-failures",
    "Handle cache failures",
    {}
  ],
  [
    725,
    "cookbook-cache",
    "cookbook/cache/diagnose-stale-cache-entries",
    "Diagnose stale cache entries",
    {}
  ],
  [
    726,
    "cookbook-enterprise",
    "cookbook/enterprise/run-a-transaction",
    "Run a transaction",
    {}
  ],
  [
    727,
    "cookbook-enterprise",
    "cookbook/enterprise/recover-from-commit-ambiguity",
    "Recover from commit ambiguity",
    {}
  ],
  [
    728,
    "cookbook-enterprise",
    "cookbook/enterprise/use-unit-of-work",
    "Use Unit of Work",
    {}
  ],
  [
    729,
    "cookbook-enterprise",
    "cookbook/enterprise/record-domain-events",
    "Record domain events",
    {}
  ],
  [
    730,
    "cookbook-enterprise",
    "cookbook/enterprise/write-an-outbox-record",
    "Write an outbox record",
    {}
  ],
  [
    731,
    "cookbook-enterprise",
    "cookbook/enterprise/dispatch-the-outbox-safely",
    "Dispatch the outbox safely",
    {}
  ],
  [
    732,
    "cookbook-enterprise",
    "cookbook/enterprise/add-tamper-evident-audit",
    "Add tamper-evident audit",
    {}
  ],
  [
    733,
    "cookbook-enterprise",
    "cookbook/enterprise/verify-the-audit-chain",
    "Verify the audit chain",
    {}
  ],
  [
    734,
    "cookbook-schema",
    "cookbook/schema-migrations/create-a-collection",
    "Create a collection",
    {}
  ],
  [
    735,
    "cookbook-schema",
    "cookbook/schema-migrations/add-an-index",
    "Add an index",
    {}
  ],
  [
    736,
    "cookbook-schema",
    "cookbook/schema-migrations/add-a-validator",
    "Add a validator",
    {}
  ],
  [
    737,
    "cookbook-schema",
    "cookbook/schema-migrations/inspect-schema-drift",
    "Inspect schema drift",
    {}
  ],
  [
    738,
    "cookbook-schema",
    "cookbook/schema-migrations/generate-a-migration",
    "Generate a migration",
    {}
  ],
  [
    739,
    "cookbook-schema",
    "cookbook/schema-migrations/run-and-roll-back-migrations",
    "Run and roll back migrations",
    {}
  ],
  [
    740,
    "cookbook-schema",
    "cookbook/schema-migrations/plan-schema-synchronization",
    "Plan schema synchronization",
    {}
  ],
  [
    741,
    "cookbook-schema",
    "cookbook/schema-migrations/perform-an-online-migration",
    "Perform an online migration",
    {}
  ],
  [
    742,
    "cookbook-schema",
    "cookbook/schema-migrations/run-a-durable-backfill",
    "Run a durable backfill",
    {}
  ],
  [
    743,
    "cookbook-schema",
    "cookbook/schema-migrations/use-a-deployment-compatibility-barrier",
    "Use a deployment compatibility barrier",
    {}
  ],
  [
    744,
    "cookbook-streams",
    "cookbook/streams-files/resume-a-change-stream",
    "Resume a change stream",
    {}
  ],
  [
    745,
    "cookbook-streams",
    "cookbook/streams-files/persist-checkpoints",
    "Persist checkpoints",
    {}
  ],
  [
    746,
    "cookbook-streams",
    "cookbook/streams-files/upload-and-download-a-file",
    "Upload and download a file",
    {}
  ],
  [
    747,
    "cookbook-streams",
    "cookbook/streams-files/recover-an-interrupted-upload",
    "Recover an interrupted upload",
    {}
  ],
  [
    748,
    "cookbook-studio",
    "cookbook/data-studio/define-a-data-model-contract",
    "Define a data model contract",
    {}
  ],
  [
    749,
    "cookbook-studio",
    "cookbook/data-studio/generate-a-manifest",
    "Generate a manifest",
    {}
  ],
  [
    750,
    "cookbook-studio",
    "cookbook/data-studio/analyze-relation-indexes",
    "Analyze relation indexes",
    {}
  ],
  [
    751,
    "cookbook-studio",
    "cookbook/data-studio/explain-and-guard-a-query",
    "Explain and guard a query",
    {}
  ],
  [
    752,
    "cookbook-studio",
    "cookbook/data-studio/preview-factories",
    "Preview factories",
    {}
  ],
  [
    753,
    "cookbook-studio",
    "cookbook/data-studio/run-deterministic-seeds",
    "Run deterministic seeds",
    {}
  ],
  [
    754,
    "cookbook-studio",
    "cookbook/data-studio/create-a-story-and-snapshot",
    "Create a story and snapshot",
    {}
  ],
  [
    755,
    "cookbook-studio",
    "cookbook/data-studio/start-the-local-studio-server",
    "Start the local Studio server",
    {}
  ],
  [
    756,
    "cookbook-production",
    "cookbook/production/size-a-pool",
    "Size a pool",
    {}
  ],
  [
    757,
    "cookbook-production",
    "cookbook/production/configure-deadlines",
    "Configure deadlines",
    {}
  ],
  [
    758,
    "cookbook-production",
    "cookbook/production/export-prometheus-metrics",
    "Export Prometheus metrics",
    {}
  ],
  [
    759,
    "cookbook-production",
    "cookbook/production/inspect-traces-and-the-flight-recorder",
    "Inspect traces and the flight recorder",
    {}
  ],
  [
    760,
    "cookbook-production",
    "cookbook/production/add-readiness-and-liveness-endpoints",
    "Add readiness and liveness endpoints",
    {}
  ],
  [
    761,
    "cookbook-production",
    "cookbook/production/perform-graceful-shutdown",
    "Perform graceful shutdown",
    {}
  ],
  [
    762,
    "cookbook-production",
    "cookbook/production/validate-a-release",
    "Validate a release",
    {}
  ],
  [
    763,
    "cookbook-production",
    "cookbook/production/run-failure-injection-tests",
    "Run failure-injection tests",
    {}
  ],
  [
    764,
    "applications",
    "applications",
    "Complete Applications",
    {
      "badge": "Applications",
      "badgeTone": "success",
      "index": true
    }
  ],
  [
    765,
    "applications",
    "applications/article-platform",
    "Article Platform",
    {
      "pageType": "tutorial",
      "capabilities": [
        "driver-crud",
        "model",
        "query-builder",
        "relations",
        "schema",
        "migration",
        "validation",
        "http",
        "testing"
      ]
    }
  ],
  [
    766,
    "applications",
    "applications/multi-tenant-commerce",
    "Multi-Tenant Commerce Platform",
    {
      "pageType": "tutorial",
      "capabilities": [
        "named-connections",
        "tenancy",
        "optimistic-concurrency",
        "field-protection",
        "transactions",
        "unit-of-work",
        "outbox",
        "audit",
        "cache",
        "access-control",
        "failure-testing"
      ]
    }
  ],
  [
    767,
    "applications",
    "applications/enterprise-operations",
    "Enterprise Operations Platform",
    {
      "pageType": "tutorial",
      "capabilities": [
        "profiles",
        "topology",
        "observability",
        "health",
        "schema-manifests",
        "online-migrations",
        "durable-backfills",
        "deployment-barriers",
        "data-studio",
        "release-gates",
        "runbooks"
      ]
    }
  ],
  [
    768,
    "internals",
    "internals",
    "Internal Architecture",
    {
      "badge": "Internal",
      "badgeTone": "dark",
      "stability": "internal",
      "index": true
    }
  ],
  [
    769,
    "internals",
    "internals/source-layout",
    "Source Layout",
    {}
  ],
  [
    770,
    "internals",
    "internals/public-entrypoints",
    "Public Entrypoints",
    {}
  ],
  [
    771,
    "internals",
    "internals/bson-runtime-integration",
    "BSON Runtime Integration",
    {}
  ],
  [
    772,
    "internals",
    "internals/wire-protocol",
    "Wire Protocol",
    {}
  ],
  [
    773,
    "internals",
    "internals/connection-and-pool-state-machines",
    "Connection and Pool State Machines",
    {}
  ],
  [
    774,
    "internals",
    "internals/topology-and-sdam",
    "Topology and SDAM",
    {}
  ],
  [
    775,
    "internals",
    "internals/server-monitoring",
    "Server Monitoring",
    {}
  ],
  [
    776,
    "internals",
    "internals/server-selection",
    "Server Selection",
    {}
  ],
  [
    777,
    "internals",
    "internals/operation-context",
    "Operation Context",
    {}
  ],
  [
    778,
    "internals",
    "internals/command-descriptor-registry",
    "Command Descriptor Registry",
    {}
  ],
  [
    779,
    "internals",
    "internals/operation-executor",
    "Operation Executor",
    {}
  ],
  [
    780,
    "internals",
    "internals/retry-budget",
    "Retry Budget",
    {}
  ],
  [
    781,
    "internals",
    "internals/delivery-ledger",
    "Delivery Ledger",
    {}
  ],
  [
    782,
    "internals",
    "internals/post-acknowledgement-coordinator",
    "Post-Acknowledgement Coordinator",
    {}
  ],
  [
    783,
    "internals",
    "internals/cursor-state-machine",
    "Cursor State Machine",
    {}
  ],
  [
    784,
    "internals",
    "internals/session-and-transaction-state",
    "Session and Transaction State",
    {}
  ],
  [
    785,
    "internals",
    "internals/model-definition-compiler",
    "Model Definition Compiler",
    {}
  ],
  [
    786,
    "internals",
    "internals/identity-planner",
    "Identity Planner",
    {}
  ],
  [
    787,
    "internals",
    "internals/query-ast-compiler",
    "Query AST Compiler",
    {}
  ],
  [
    788,
    "internals",
    "internals/write-plan-compiler",
    "Write Plan Compiler",
    {}
  ],
  [
    789,
    "internals",
    "internals/relation-runtime",
    "Relation Runtime",
    {}
  ],
  [
    790,
    "internals",
    "internals/query-cache-coordinator",
    "Query Cache Coordinator",
    {}
  ],
  [
    791,
    "internals",
    "internals/unit-of-work",
    "Unit of Work",
    {}
  ],
  [
    792,
    "internals",
    "internals/audit-and-outbox",
    "Audit and Outbox",
    {}
  ],
  [
    793,
    "internals",
    "internals/schema-and-migrator",
    "Schema and Migrator",
    {}
  ],
  [
    794,
    "internals",
    "internals/online-migration-and-backfill",
    "Online Migration and Backfill",
    {}
  ],
  [
    795,
    "internals",
    "internals/data-studio-architecture",
    "Data Studio Architecture",
    {}
  ],
  [
    796,
    "internals",
    "internals/extension-registries",
    "Extension Registries",
    {}
  ],
  [
    797,
    "internals",
    "internals/observability-architecture",
    "Observability Architecture",
    {}
  ],
  [
    798,
    "internals",
    "internals/compatibility-and-release-tooling",
    "Compatibility and Release Tooling",
    {}
  ],
  [
    799,
    "reference",
    "reference",
    "Generated Reference",
    {
      "badge": "Generated",
      "badgeTone": "secondary",
      "stability": "generated",
      "index": true
    }
  ],
  [
    800,
    "reference",
    "reference/imports",
    "Public Import Map",
    {}
  ],
  [
    801,
    "reference",
    "reference/root-export-reference",
    "Root Export Reference",
    {}
  ],
  [
    802,
    "reference",
    "reference/core-entrypoint-reference",
    "Core Entrypoint Reference",
    {}
  ],
  [
    803,
    "reference",
    "reference/driver-entrypoint-reference",
    "Driver Entrypoint Reference",
    {}
  ],
  [
    804,
    "reference",
    "reference/orm-entrypoint-reference",
    "ORM Entrypoint Reference",
    {}
  ],
  [
    805,
    "reference",
    "reference/enterprise-entrypoint-reference",
    "Enterprise Entrypoint Reference",
    {}
  ],
  [
    806,
    "reference",
    "reference/migrations-entrypoint-reference",
    "Migrations Entrypoint Reference",
    {}
  ],
  [
    807,
    "reference",
    "reference/observability-entrypoint-reference",
    "Observability Entrypoint Reference",
    {}
  ],
  [
    808,
    "reference",
    "reference/integrations-entrypoint-reference",
    "Integrations Entrypoint Reference",
    {}
  ],
  [
    809,
    "reference",
    "reference/console-entrypoint-reference",
    "Console Entrypoint Reference",
    {}
  ],
  [
    810,
    "reference",
    "reference/config-entrypoint-reference",
    "Config Entrypoint Reference",
    {}
  ],
  [
    811,
    "reference",
    "reference/testing-entrypoint-reference",
    "Testing Entrypoint Reference",
    {}
  ],
  [
    812,
    "reference",
    "reference/extensions-entrypoint-reference",
    "Extensions Entrypoint Reference",
    {}
  ],
  [
    813,
    "reference",
    "reference/grid-fs-entrypoint-reference",
    "GridFS Entrypoint Reference",
    {}
  ],
  [
    814,
    "reference",
    "reference/data-studio-export-reference",
    "Data Studio Export Reference",
    {}
  ],
  [
    815,
    "reference",
    "reference/api-by-class-and-function",
    "API by Class and Function",
    {}
  ],
  [
    816,
    "reference",
    "reference/configuration-reference",
    "Configuration Reference",
    {}
  ],
  [
    817,
    "reference",
    "reference/environment-variable-reference",
    "Environment Variable Reference",
    {}
  ],
  [
    818,
    "reference",
    "reference/profile-difference-reference",
    "Profile Difference Reference",
    {}
  ],
  [
    819,
    "reference",
    "reference/service-binding-reference",
    "Service Binding Reference",
    {}
  ],
  [
    820,
    "reference",
    "reference/application-helper-reference",
    "Application Helper Reference",
    {}
  ],
  [
    821,
    "reference",
    "reference/cli-command-reference",
    "CLI Command Reference",
    {}
  ],
  [
    822,
    "reference",
    "reference/event-reference",
    "Event Reference",
    {}
  ],
  [
    823,
    "reference",
    "reference/metric-reference",
    "Metric Reference",
    {}
  ],
  [
    824,
    "reference",
    "reference/trace-and-flight-record-reference",
    "Trace and Flight Record Reference",
    {}
  ],
  [
    825,
    "reference",
    "reference/error-code-reference",
    "Error Code Reference",
    {}
  ],
  [
    826,
    "reference",
    "reference/delivery-state-reference",
    "Delivery State Reference",
    {}
  ],
  [
    827,
    "reference",
    "reference/topology-capability-reference",
    "Topology Capability Reference",
    {}
  ],
  [
    828,
    "reference",
    "reference/compatibility-and-deprecation-reference",
    "Compatibility and Deprecation Reference",
    {}
  ],
  [
    829,
    "reference",
    "reference/glossary",
    "Glossary",
    {}
  ]
];

const GROUPS_BY_KEY = new Map(RAWMONGO_DOCS_GROUPS.map((group) => [group.key, group]));
const BOOKS_BY_KEY = new Map(RAWMONGO_DOCS_BOOKS.map((book) => [book.key, book]));
const ALLOWED_PAGE_TYPES = new Set(RAWMONGO_DOCS_PAGE_TYPES);
const ALLOWED_STATUSES = new Set(RAWMONGO_DOCS_STATUSES);
const ALLOWED_CONTENT_STATUSES = new Set(RAWMONGO_DOCS_CONTENT_STATUSES);
const MODULE_SLUGS = new Set(RAWMONGO_SUBMODULES.map((entry) => entry.slug));

function clean(value) { return String(value ?? '').trim(); }
function pathParts(value) { return clean(value).split('/').map(clean).filter(Boolean); }
function camelCase(value) {
  const words = clean(value).replaceAll('/', '-').split(/[^a-zA-Z0-9]+/g).filter(Boolean);
  if (!words.length) return 'index';
  return words.map((word, index) => {
    const normalized = word.toLowerCase();
    return index === 0 ? normalized : normalized.charAt(0).toUpperCase() + normalized.slice(1);
  }).join('');
}
function canonicalIdentity(path, indexPage) {
  const normalized = clean(path).replace(/^\/+|\/+$/g, '');
  if (!normalized) return { slug: 'index', method: 'index', routeName: 'index', view: 'docs.rawmongo.index', source: 'resources/views/docs/rawmongo/index.md', docPath: 'rawmongo' };
  const parts = pathParts(normalized); const dotPath = parts.join('.');
  return {
    slug: normalized,
    method: camelCase(indexPage ? `${normalized}/index` : normalized),
    routeName: indexPage ? `${dotPath}.index` : dotPath,
    view: `docs.rawmongo.${indexPage ? `${dotPath}.index` : dotPath}`,
    source: `resources/views/docs/rawmongo/${indexPage ? `${normalized}/index.md` : `${normalized}.md`}`,
    docPath: `rawmongo/${normalized}`,
  };
}
function words(value) { return clean(value).replace(/[`_*()@]/g, ' ').split(/[^a-zA-Z0-9+.-]+/g).map((item) => item.toLowerCase()).filter((item) => item.length > 1); }
function unique(values) { return [...new Set((values || []).map(clean).filter(Boolean))]; }
function descriptionFor(title, group, type) {
  if (type === 'tutorial') return `Build ${title} through supported, topology-aware RawMongo contracts.`;
  if (type === 'operation') return `Operate ${title} with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.`;
  if (type === 'how-to') return `Complete ${title} through a focused RawMongo recipe with requirements, cleanup, and failure behavior.`;
  if (type === 'reference') return `Reference the source-derived RawMongo contracts for ${title}.`;
  if (type === 'internal') return `Study ${title} as internal architecture rather than an ordinary public application contract.`;
  if (type === 'migration') return `Evolve ${title} through compatibility-preserving, production-safe RawMongo procedures.`;
  if (type === 'module') return `${title} module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.`;
  return `Understand ${title} within ${group.label}, including topology, correctness, failure, and production behavior.`;
}
function createPage(definition) {
  const [chapter, groupKey, path, title, supplied = {}] = definition;
  const group = GROUPS_BY_KEY.get(groupKey); if (!group) throw new Error(`Unknown RawMongo docs group '${groupKey}'.`);
  const book = BOOKS_BY_KEY.get(group.book); if (!book) throw new Error(`Unknown RawMongo docs book '${group.book}'.`);
  const identity = canonicalIdentity(path, supplied.index === true);
  const pageType = supplied.pageType || group.pageType;
  const stability = supplied.stability || (group.status === 'internal' ? 'internal' : group.status === 'generated' ? 'generated' : 'public');
  const moduleSlug = MODULE_SLUGS.has(identity.slug) ? identity.slug : null;
  return {
    chapter, id: path ? `rawmongo-${path.replaceAll('/', '-')}` : 'rawmongo-index', ...identity,
    path: clean(path), title: clean(title), label: clean(supplied.label || title),
    book: book.key, group: group.key, order: chapter * 10, bookOrder: book.order, groupOrder: group.order,
    tocDepth: Number.isInteger(supplied.tocDepth) ? supplied.tocDepth : 4,
    icon: clean(supplied.icon || group.icon), badge: clean(supplied.badge), badgeTone: clean(supplied.badgeTone),
    description: clean(supplied.description || descriptionFor(title, group, pageType)),
    keywords: unique(['rawmongo', group.key, group.label.toLowerCase(), ...words(title), ...(supplied.keywords || [])]),
    aliases: unique(supplied.aliases || []), layer: supplied.layer || group.layer, pageType,
    audience: unique(supplied.audience || group.audience), stability,
    status: supplied.status || group.status, contentStatus: supplied.contentStatus || 'published',
    topology: unique(supplied.topology || group.topology), capabilities: unique([...(group.capabilities || []), ...(supplied.capabilities || [])]),
    imports: unique(supplied.imports || (group.layer === 'bson' ? ['#bson', '#rawmongo'] : ['#rawmongo'])),
    sourceRefs: unique([...(group.sourceRefs || []), ...(supplied.sourceRefs || [])]), testRefs: unique(supplied.testRefs || []),
    exampleIds: unique(supplied.exampleIds || []), related: unique(supplied.related || []), prerequisites: unique(supplied.prerequisites || []),
    publicationPhase: Number(supplied.publicationPhase) || group.publicationPhase || book.publicationPhase || 1,
    pillar: supplied.pillar || group.pillar, featured: supplied.featured === true || chapter === 1,
    index: supplied.index === true, module: moduleSlug, since: clean(supplied.since || '1.0.0'),
    validationStatus: clean(supplied.validationStatus || 'source-audited'), sourceRevision: RAWMONGO_DOCS_SOURCE_REVISION,
  };
}

const BASE_PAGES = PAGE_DEFINITIONS.map(createPage);
export const RAWMONGO_DOCS_PAGES = deepFreeze(BASE_PAGES.map((page, index) => ({
  ...page,
  prerequisites: page.prerequisites.length ? page.prerequisites : (index > 0 ? [BASE_PAGES[index - 1].id] : []),
  related: unique([...page.related, BASE_PAGES[index - 1]?.id, BASE_PAGES[index + 1]?.id]),
})));

const PAGE_LOOKUP = new Map();
for (const page of RAWMONGO_DOCS_PAGES) {
  for (const value of [page.id, page.slug, page.path, page.routeName, page.docPath, page.view, page.source, ...(page.aliases || [])]) {
    const key = clean(value).replace(/^\/+|\/+$/g, '').toLowerCase(); if (key) PAGE_LOOKUP.set(key, page);
  }
}

export function rawMongoDocsPage(value) {
  const key = clean(value).replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!key || key === 'rawmongo') return RAWMONGO_DOCS_PAGES[0];
  return PAGE_LOOKUP.get(key) || PAGE_LOOKUP.get(`rawmongo/${key}`) || null;
}
export function rawMongoDocsPagesByGroup(value) { const key = clean(value).toLowerCase(); return RAWMONGO_DOCS_PAGES.filter((page) => page.group === key); }
export function rawMongoDocsPagesByBook(value) { const key = clean(value).toLowerCase(); return RAWMONGO_DOCS_PAGES.filter((page) => page.book === key); }
export function rawMongoSubmodule(value) {
  const key = clean(value).toLowerCase();
  return RAWMONGO_SUBMODULES.find((item) => item.slug === key || item.id.toLowerCase() === key || (item.aliases || []).some((alias) => clean(alias).toLowerCase() === key)) || null;
}

export function validateRawMongoCatalog(items = RAWMONGO_SUBMODULES) {
  const errors = []; const ids = new Set(); const slugs = new Set(); const groups = new Set(RAWMONGO_GROUPS.map((group) => group.key));
  for (const [index,item] of (Array.isArray(items) ? items : []).entries()) {
    const location = `RAWMONGO_SUBMODULES[${index}]`; if (!item?.id || !item?.slug || !item?.label) errors.push(`${location} requires id, slug, and label.`);
    if (!groups.has(item?.group)) errors.push(`${location} uses unknown group '${item?.group}'.`);
    if (ids.has(item?.id)) errors.push(`${location} duplicates id '${item.id}'.`); if (slugs.has(item?.slug)) errors.push(`${location} duplicates slug '${item.slug}'.`);
    ids.add(item?.id); slugs.add(item?.slug);
  }
  for (const slug of ['admin','auth','builder','change-stream','collection','cursor','db','gridfs','migrator','model','mongo','mongo-client','pool','protocol','schema','session','validator']) if (!slugs.has(slug)) errors.push(`Missing canonical RawMongo submodule '${slug}'.`);
  if (errors.length) { const error = new Error(`Invalid RawMongo module catalog:
- ${errors.join('\n- ')}`); error.code='RAWMONGO_CATALOG_INVALID'; error.details=errors; throw error; }
  return true;
}

export function validateRawMongoDocsCatalog() {
  const errors=[]; const ids=new Set(); const paths=new Set(); const methods=new Set(); const routes=new Set(); const views=new Set(); const sources=new Set(); const chapters=new Set();
  if (!RAWMONGO_DOCS_PAGES.length) errors.push('RawMongo documentation catalogue is empty.');
  for (const [index,page] of RAWMONGO_DOCS_PAGES.entries()) {
    const location=`RAWMONGO_DOCS_PAGES[${index}]`; const expected=index+1;
    if (page.chapter!==expected) errors.push(`${location} chapter must be ${expected}.`); if (chapters.has(page.chapter)) errors.push(`${location} duplicates chapter ${page.chapter}.`); chapters.add(page.chapter);
    for (const [label,value,set] of [['id',page.id,ids],['path',page.path,paths],['method',page.method,methods],['routeName',page.routeName,routes],['view',page.view,views],['source',page.source,sources]]) {
      const normalized=clean(value); if (!normalized && !(label==='path'&&page.chapter===1)) errors.push(`${location} requires ${label}.`); if (set.has(normalized)) errors.push(`${location} duplicates ${label} '${normalized}'.`); set.add(normalized);
    }
    if (!GROUPS_BY_KEY.has(page.group)) errors.push(`${location} references unknown group '${page.group}'.`); if (!BOOKS_BY_KEY.has(page.book)) errors.push(`${location} references unknown book '${page.book}'.`);
    if (!ALLOWED_PAGE_TYPES.has(page.pageType)) errors.push(`${location} has invalid pageType '${page.pageType}'.`); if (!ALLOWED_STATUSES.has(page.status)) errors.push(`${location} has invalid status '${page.status}'.`); if (!ALLOWED_CONTENT_STATUSES.has(page.contentStatus)) errors.push(`${location} has invalid contentStatus '${page.contentStatus}'.`);
    if (!Array.isArray(page.topology)||!Array.isArray(page.capabilities)||!Array.isArray(page.sourceRefs)) errors.push(`${location} requires topology, capabilities, and sourceRefs arrays.`);
    const expectedIdentity=canonicalIdentity(page.path,page.index===true); for (const key of ['slug','method','routeName','view','source','docPath']) if (page[key]!==expectedIdentity[key]) errors.push(`${location} ${key} is not canonical.`);
  }
  for (const group of RAWMONGO_DOCS_GROUPS) if (!rawMongoDocsPagesByGroup(group.key).length) errors.push(`Documentation group '${group.key}' has no pages.`);
  for (const book of RAWMONGO_DOCS_BOOKS) if (!rawMongoDocsPagesByBook(book.key).length) errors.push(`Documentation book '${book.key}' has no pages.`);
  for (const module of RAWMONGO_SUBMODULES) if (!rawMongoDocsPage(module.slug)) errors.push(`Module hub '${module.slug}' has no canonical page.`);
  if (errors.length) { const error=new Error(`Invalid RawMongo documentation catalogue:
- ${errors.join('\n- ')}`); error.code='RAWMONGO_DOCS_CATALOG_INVALID'; error.details=errors; throw error; }
  return true;
}

validateRawMongoCatalog();
validateRawMongoDocsCatalog();
export default RAWMONGO_DOCS_PAGES;
