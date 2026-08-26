# Progressive Example Ladder

All 100 requested examples are source-audited. Each directory includes complete code, exact run instructions, topology requirements, expected behavior, cleanup, and the mandatory file presentation format.

1. [Public API and Package Surface](001-public-api-and-package-surface/README.md) — Source-verified offline; Layer A — Raw BSON.
2. [BSON Primitives](002-bson-primitives/README.md) — Source-verified offline; Layer A — Raw BSON.
3. [BSON Serialize and Deserialize](003-bson-serialize-and-deserialize/README.md) — Source-verified offline; Layer A — Raw BSON.
4. [EJSON](004-ejson/README.md) — Source-verified offline; Layer A — Raw BSON.
5. [BSON Security Budgets](005-bson-security-budgets/README.md) — Source-verified offline; Layer A — Raw BSON.
6. [BSON Document Views](006-bson-document-views/README.md) — Source-verified offline; Layer A — Raw BSON.
7. [BSON Streaming](007-bson-streaming/README.md) — Source-verified offline; Layer A — Raw BSON.
8. [BSON RawMongo Codec](008-bson-rawmongo-codec/README.md) — Source-verified offline; Layer A — Raw BSON.
9. [MongoClient Quick Start](009-mongoclient-quick-start/README.md) — Topology-gated; Layer B — Core Mongo Driver.
10. [Application Service Provider](010-application-service-provider/README.md) — Framework/application integration; Layer B — Core Mongo Driver.
11. [URI Resolution and Redaction](011-uri-resolution-and-redaction/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
12. [Authentication](012-authentication/README.md) — Topology-gated; Layer B — Core Mongo Driver.
13. [TLS](013-tls/README.md) — Topology-gated; Layer B — Core Mongo Driver.
14. [Connection Pool](014-connection-pool/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
15. [Topology and Server Selection](015-topology-and-server-selection/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
16. [Operation Context](016-operation-context/README.md) — Source-verified offline; RawMongo Operation Runtime.
17. [Deadlines and Cancellation](017-deadlines-and-cancellation/README.md) — Source-verified offline; RawMongo Operation Runtime.
18. [Delivery States](018-delivery-states/README.md) — Source-verified offline; RawMongo Operation Runtime.
19. [Retries](019-retries/README.md) — Source-verified offline; RawMongo Operation Runtime.
20. [Database and Collection Basics](020-database-and-collection-basics/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
21. [Insert Operations](021-insert-operations/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
22. [Read Operations](022-read-operations/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
23. [Update Operations](023-update-operations/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
24. [Delete Operations](024-delete-operations/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
25. [Find-and-Modify Operations](025-find-and-modify-operations/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
26. [Bulk Writes](026-bulk-writes/README.md) — Topology-gated; Layer B — Core Mongo Driver.
27. [Cursors](027-cursors/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
28. [Bounded Array Collection](028-bounded-array-collection/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
29. [Cursor Streaming](029-cursor-streaming/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
30. [Pagination](030-pagination/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
31. [Aggregation](031-aggregation/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
32. [Query Plan Guarding](032-query-plan-guarding/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
33. [Index Management](033-index-management/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
34. [Search Index APIs](034-search-index-apis/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
35. [Admin API](035-admin-api/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
36. [Sessions](036-sessions/README.md) — Source-verified offline; Layer B — Core Mongo Driver.
37. [Transactions](037-transactions/README.md) — Topology-gated; Layer B — Core Mongo Driver.
38. [Read and Write Concerns](038-read-and-write-concerns/README.md) — Topology-gated; Layer B — Core Mongo Driver.
39. [Change Streams](039-change-streams/README.md) — Topology-gated; Layer B — Core Mongo Driver.
40. [GridFS Upload](040-gridfs-upload/README.md) — Topology-gated; Layer B — Core Mongo Driver.
41. [GridFS Download](041-gridfs-download/README.md) — Topology-gated; Layer B — Core Mongo Driver.
42. [GridFS Integrity and Repair](042-gridfs-integrity-and-repair/README.md) — Topology-gated; Layer B — Core Mongo Driver.
43. [Basic Model](043-basic-model/README.md) — Source-verified offline; Layer C — ORM.
44. [Model Creation and Persistence](044-model-creation-and-persistence/README.md) — Source-verified offline; Layer C — ORM.
45. [Model Schema, Casts, and Defaults](045-model-schema-casts-and-defaults/README.md) — Source-verified offline; Layer C — ORM.
46. [Mass Assignment](046-mass-assignment/README.md) — Source-verified offline; Layer C — ORM.
47. [Model Attributes and Serialization](047-model-attributes-and-serialization/README.md) — Source-verified offline; Layer C — ORM.
48. [Model Dirty Tracking](048-model-dirty-tracking/README.md) — Source-verified offline; Layer C — ORM.
49. [Atomic Model Mutations](049-atomic-model-mutations/README.md) — Source-verified offline; Layer C — ORM.
50. [Model Hooks](050-model-hooks/README.md) — Source-verified offline; Layer C — ORM.
51. [Model Plugins and Extensions](051-model-plugins-and-extensions/README.md) — Source-verified offline; Layer C — ORM.
52. [QueryBuilder Quick Start](052-querybuilder-quick-start/README.md) — Source-verified offline; Layer C — ORM.
53. [Advanced Query Conditions](053-advanced-query-conditions/README.md) — Source-verified offline; Layer C — ORM.
54. [Query Builder Mutation](054-query-builder-mutation/README.md) — Source-verified offline; Layer C — ORM.
55. [Scopes](055-scopes/README.md) — Source-verified offline; Layer C — ORM.
56. [Query Macros](056-query-macros/README.md) — Source-verified offline; Layer C — ORM.
57. [Immutable Query Builders](057-immutable-query-builders/README.md) — Source-verified offline; Layer C — ORM.
58. [Query Caching](058-query-caching/README.md) — Source-verified offline; Layer C — ORM.
59. [Cache Stampede Protection](059-cache-stampede-protection/README.md) — Source-verified offline; Layer C — ORM.
60. [One-to-One and One-to-Many Relationships](060-one-to-one-and-one-to-many-relationships/README.md) — Source-verified offline; Layer C — ORM.
61. [Many-to-Many Relationships](061-many-to-many-relationships/README.md) — Source-verified offline; Layer C — ORM.
62. [Through and Polymorphic Relationships](062-through-and-polymorphic-relationships/README.md) — Source-verified offline; Layer C — ORM.
63. [Relation Counts and Existence](063-relation-counts-and-existence/README.md) — Source-verified offline; Layer C — ORM.
64. [N+1 Avoidance](064-n-1-avoidance/README.md) — Source-verified offline; Layer C — ORM.
65. [Repositories](065-repositories/README.md) — Source-verified offline; Layer C — ORM.
66. [Tenant Repository](066-tenant-repository/README.md) — Source-verified offline; Layer C — ORM.
67. [Tenant Context](067-tenant-context/README.md) — Source-verified offline; Layer C — ORM.
68. [Model Factories](068-model-factories/README.md) — Source-verified offline; Layer C — ORM.
69. [Faker Integration](069-faker-integration/README.md) — Framework/application integration; Layer C — ORM.
70. [RawNode Validator Integration](070-rawnode-validator-integration/README.md) — Framework/application integration; Layer C — ORM.
71. [Unit of Work](071-unit-of-work/README.md) — Source-verified offline; Layer D — Enterprise Persistence.
72. [Domain Events](072-domain-events/README.md) — Source-verified offline; Layer D — Enterprise Persistence.
73. [Transactional Outbox](073-transactional-outbox/README.md) — Source-verified offline; Layer D — Enterprise Persistence.
74. [Audit Trail](074-audit-trail/README.md) — Source-verified offline; Layer D — Enterprise Persistence.
75. [Desired-State Schema](075-desired-state-schema/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
76. [Schema Inspection](076-schema-inspection/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
77. [Schema Planning](077-schema-planning/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
78. [Safe Schema Synchronization](078-safe-schema-synchronization/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
79. [Creating a Migration](079-creating-a-migration/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
80. [Running Migrations](080-running-migrations/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
81. [Fenced Migration Lease](081-fenced-migration-lease/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
82. [Migration Checksum Divergence](082-migration-checksum-divergence/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
83. [Schema Generation](083-schema-generation/README.md) — Source-verified offline; Layer E — Schema and Migration Tooling.
84. [RawMongo Doctor](084-rawmongo-doctor/README.md) — Source-verified offline; Production and Enterprise Operations.
85. [Metrics](085-metrics/README.md) — Source-verified offline; Production and Enterprise Operations.
86. [Health and Readiness](086-health-and-readiness/README.md) — Source-verified offline; Production and Enterprise Operations.
87. [Structured Errors](087-structured-errors/README.md) — Source-verified offline; Production and Enterprise Operations.
88. [Extension Registries](088-extension-registries/README.md) — Source-verified offline; Production and Enterprise Operations.
89. [Data Studio Installation](089-data-studio-installation/README.md) — Framework/application integration; Layer F — Data Studio.
90. [Data Studio Model Contract](090-data-studio-model-contract/README.md) — Source-verified offline; Layer F — Data Studio.
91. [Data Studio Linting](091-data-studio-linting/README.md) — Source-verified offline; Layer F — Data Studio.
92. [Schema Drift and Index Coverage](092-schema-drift-and-index-coverage/README.md) — Source-verified offline; Layer F — Data Studio.
93. [Query Plan Analysis](093-query-plan-analysis/README.md) — Source-verified offline; Layer F — Data Studio.
94. [Factory Preview and Deterministic Seeds](094-factory-preview-and-deterministic-seeds/README.md) — Source-verified offline; Layer F — Data Studio.
95. [Data Stories and Snapshots](095-data-stories-and-snapshots/README.md) — Source-verified offline; Layer F — Data Studio.
96. [Data Studio Manifest](096-data-studio-manifest/README.md) — Source-verified offline; Layer F — Data Studio.
97. [Data Studio Cache and Outbox Diagnostics](097-data-studio-cache-and-outbox-diagnostics/README.md) — Source-verified offline; Layer F — Data Studio.
98. [Local Data Studio](098-local-data-studio/README.md) — Framework/application integration; Layer F — Data Studio.
99. [HTTP CRUD API](099-http-crud-api/README.md) — Topology-gated; RawNode Framework Integration.
100. [Live Dashboard with Change Streams](100-live-dashboard-with-change-streams/README.md) — Topology-gated; RawNode Framework Integration.
