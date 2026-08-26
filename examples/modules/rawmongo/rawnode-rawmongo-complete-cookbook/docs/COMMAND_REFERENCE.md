# RawMongo and Data Studio Command Reference

Every signature below comes from current command descriptors. Finite commands are expected to remain listener-free and background-worker-free under the Console boot policy. Destructive commands must pass the current confirmation/intent policy.

## RawMongo commands

| Command | Exact signature | Boot | Destructive | Description |
|---|---|---|---|---|
| mongo:doctor | `mongo:doctor` | application | False | Inspect RawMongo topology, pools, capabilities, sessions, cursors, TLS, metrics, migrations and health. |
| mongo:health | `mongo:health {--deep} {--timeout-ms=2000}` | application | False | Inspect RawMongo liveness, readiness, deep connectivity, topology, and pool saturation. |
| mongo:audit:verify | `mongo:audit:verify {--stream=} {--limit=} {--strict}` | application | False | Verify the cryptographic continuity of a configured tamper-evident RawMongo audit stream. |
| mongo:outbox:status | `mongo:outbox:status {--database=} {--collection=rawmongo_outbox}` | application | False | Inspect bounded transactional-outbox backlog, processing leases, retries, deliveries, and dead letters. |
| mongo:connections | `mongo:connections` | application | False | Inspect application-scoped named RawMongo connections and factories. |
| mongo:metrics | `mongo:metrics {--prometheus}` | application | False | Inspect bounded RawMongo metrics or render Prometheus exposition text. |
| mongo:flight | `mongo:flight {--limit=100} {--kind=}` | application | False | Inspect the bounded, redacted RawMongo operation flight recorder. |
| mongo:traces | `mongo:traces {--limit=100}` | application | False | Inspect bounded RawMongo tracing state and recently completed spans. |
| mongo:resources | `mongo:resources` | application | False | Inspect hierarchical RawMongo byte budgets and unreleased reservations. |
| mongo:descriptors | `mongo:descriptors` | application | False | Inspect the frozen command semantics registry used for routing, retries, sessions, caching and redaction. |
| mongo:types | `mongo:types {--output=types/rawmongo-models.d.ts} {--models=} {--dry-run} {--force}` | application | False | Generate deterministic model-aware TypeScript declarations from compiled RawMongo definitions. |
| make:migration | `make:migration {name} {--create=} {--table=} {--collection=} {--schema=} {--retarget-schema} {--path=} {--schemas-path=} {--filename=} {--database=} {--connection=} {--lock-timeout-ms=} {--dry-run} {--diff} {--force}` | none | False | Create an immutable, self-contained RawMongo migration. |
| make:schema | `make:schema {name} {--collection=} {--path=} {--connection=} {--database=} {--empty} {--no-timestamps} {--dry-run} {--diff} {--force}` | none | False | Create a MongoDB-native desired-state schema definition. |
| mongo:migrate | `mongo:migrate {--path=} {--database=} {--connection=} {--dry-run} {--force}` | application | False | Run pending RawMongo migrations under a renewable fenced lease. |
| mongo:rollback | `mongo:rollback {--step=1} {--path=} {--database=} {--connection=} {--force}` | application | True | Rollback one or more RawMongo migration batches under a fenced lease. |
| mongo:refresh | `mongo:refresh {--path=} {--database=} {--connection=} {--force}` | application | True | Rollback all migrations and run them again. |
| mongo:migrate:status | `mongo:migrate:status {--path=} {--database=} {--connection=}` | application | False | Show applied, pending, failed, and checksum-diverged migrations. |
| mongo:migrate:validate | `mongo:migrate:validate {--path=} {--database=} {--connection=} {--strict}` | application | False | Validate applied migration checksums against the current source files. |
| mongo:schema:list | `mongo:schema:list {--path=} {--recursive} {--no-recursive}` | none | False | List trusted application RawMongo schema definitions without connecting to MongoDB. |
| mongo:schema:validate | `mongo:schema:validate {schema?} {--path=} {--strict}` | none | False | Validate schema modules, collection targets, options, and index identities without connecting to MongoDB. |
| mongo:schema:inspect | `mongo:schema:inspect {collection?} {--schema=} {--path=} {--database=} {--connection=}` | application | False | Inspect a live MongoDB collection, options, validators, and indexes. |
| mongo:schema:plan | `mongo:schema:plan {collection?} {--schema=} {--path=} {--database=} {--connection=} {--strict}` | application | False | Compare a desired-state schema with MongoDB without mutating the database. |
| mongo:schema:sync | `mongo:schema:sync {collection?} {--schema=} {--path=} {--database=} {--connection=} {--apply} {--dry-run} {--destructive} {--drop-unknown} {--rebuild-changed} {--force} {--no-lock}` | application | False | Apply safe desired-state changes under a fenced lease; destructive index actions remain explicit. |

## Data Studio commands

| Command | Exact signature | Boot | Destructive | Description |
|---|---|---|---|---|
| make:data-model | `make:data-model {name} {--preset=default} {--collection=} {--tenant} {--cache} {--schema} {--migration} {--factory} {--seed} {--repository} {--observer} {--validator} {--event} {--story} {--test} {--all} {--dry-run} {--diff} {--force}` | none | False | Generate a complete RawMongo model feature. |
| make:data-schema | `make:data-schema {name} {--collection=} {--tenant} {--dry-run} {--diff} {--force}` | none | False | Generate a desired-state RawMongo schema. |
| make:data-migration | `make:data-migration {name} {--collection=} {--tenant} {--dry-run} {--diff} {--force}` | none | False | Generate a context-injected RawMongo migration. |
| make:data-definition | `make:data-definition {name} {--collection=} {--tenant} {--cache} {--dry-run} {--diff} {--force}` | none | False | Generate a Data Studio model definition. |
| make:data-factory | `make:data-factory {name} {--tenant} {--dry-run} {--diff} {--force}` | none | False | Generate a RawNode Faker/RawMongo factory. |
| make:data-seed | `make:data-seed {name} {--dry-run} {--diff} {--force}` | none | False | Generate a bounded idempotent data seed. |
| make:data-repository | `make:data-repository {name} {--dry-run} {--diff} {--force}` | none | False | Generate a RawMongo repository. |
| make:data-observer | `make:data-observer {name} {--dry-run} {--diff} {--force}` | none | False | Generate a model observer. |
| make:data-validator | `make:data-validator {name} {--tenant} {--dry-run} {--diff} {--force}` | none | False | Generate a data validator contract. |
| make:data-event | `make:data-event {name} {--dry-run} {--diff} {--force}` | none | False | Generate a model domain event. |
| make:data-query | `make:data-query {name} {--dry-run} {--diff} {--force}` | none | False | Generate a reusable query definition. |
| make:data-projection | `make:data-projection {name} {--dry-run} {--diff} {--force}` | none | False | Generate an event projection definition. |
| make:data-scope | `make:data-scope {name} {--dry-run} {--diff} {--force}` | none | False | Generate a reusable model query scope. |
| make:data-cast | `make:data-cast {name} {--dry-run} {--diff} {--force}` | none | False | Generate a custom RawMongo cast. |
| make:data-backfill | `make:data-backfill {name} {--collection=} {--dry-run} {--diff} {--force}` | none | False | Generate a resumable backfill definition. |
| make:data-story | `make:data-story {subject} {story=default} {--tenant} {--dry-run} {--diff} {--force}` | none | False | Generate a deterministic data story. |
| make:data-test | `make:data-test {name} {--collection=} {--dry-run} {--diff} {--force}` | none | False | Generate a Data Studio contract test. |
| db:studio:doctor | `db:studio:doctor {--require-manifest} {--refresh}` | none | False | Diagnose Data Studio definitions, manifests, schema parity, indexes, relations, and runtime. |
| db:studio:health | `db:studio:health` | none | False | Inspect Data Studio readiness. |
| db:studio:metrics | `db:studio:metrics` | none | False | Inspect bounded Data Studio metrics. |
| db:validate | `db:validate {name?} {--all} {--strict} {--refresh}` | none | False | Validate one or all Data Studio definitions. |
| db:lint | `db:lint {--refresh}` | none | False | Run model/schema/index/relation/seed safety linting. |
| db:models | `db:models {--refresh}` | none | False | List compiled Data Studio models. |
| db:model:show | `db:model:show {name}` | none | False | Show one compiled model contract. |
| db:model:validate | `db:model:validate {name}` | none | False | Validate one model contract. |
| db:model:contract | `db:model:contract {name}` | none | False | Inspect model, schema, index, factory, validator, cache, and event contracts. |
| db:relations | `db:relations {model?}` | none | False | List model relationships. |
| db:relation:graph | `db:relation:graph` | none | False | Build the model relation graph. |
| db:relation:validate | `db:relation:validate {model?}` | none | False | Validate model relation targets and tenancy boundaries. |
| db:relation:indexes | `db:relation:indexes {model}` | none | False | Inspect relation and tenancy index coverage. |
| db:schemas | `db:schemas` | none | False | List desired-state schema definitions. |
| db:schema:show | `db:schema:show {name}` | none | False | Show one desired-state schema definition. |
| db:schema:inspect | `db:schema:inspect {collection} {--connection=} {--database=}` | application | False | Inspect an actual MongoDB collection. |
| db:schema:diff | `db:schema:diff {name} {--connection=} {--database=}` | application | False | Compare a desired model/schema contract with MongoDB. |
| db:schema:plan | `db:schema:plan {name} {--connection=} {--database=}` | application | False | Build a safe schema migration plan. |
| db:schema:apply | `db:schema:apply {name} {--connection=} {--database=} {--destructive} {--reason=} {--apply}` | application | True | Apply a reviewed schema plan. |
| db:indexes | `db:indexes {collection}` | application | False | List collection indexes. |
| db:index:coverage | `db:index:coverage {model}` | application | False | Inspect model index coverage. |
| db:index:plan | `db:index:plan {model}` | application | False | Build an index coverage plan. |
| db:index:apply | `db:index:apply {model} {--reason=} {--apply}` | application | True | Apply reviewed missing indexes. |
| db:migrations | `db:migrations` | application | False | Inspect migration status. |
| db:migration:show | `db:migration:show {name}` | application | False | Show one migration status record. |
| db:migrate:plan | `db:migrate:plan` | application | False | Build a migration execution plan. |
| db:migrate:verify | `db:migrate:verify` | application | False | Verify migration state and lease readiness. |
| db:migrate:repair | `db:migrate:repair {--reason=} {--apply}` | application | True | Repair migration metadata after explicit review. |
| db:migrate:lock | `db:migrate:lock` | application | False | Inspect the migration lease. |
| db:migrate:unlock | `db:migrate:unlock {--reason=} {--apply}` | application | True | Release a stale migration lease. |
| db:factories | `db:factories` | none | False | List Data Studio factories. |
| db:factory:show | `db:factory:show {name}` | none | False | Show a factory contract. |
| db:factory:preview | `db:factory:preview {name} {--count=1}` | none | False | Preview bounded synthetic records. |
| db:factory:validate | `db:factory:validate {name}` | none | False | Validate factory availability and synthetic policy. |
| db:seeds | `db:seeds` | none | False | List seed definitions. |
| db:seed:plan | `db:seed:plan {name} {--count=10} {--tenant=}` | none | False | Build a non-mutating seed plan. |
| db:seed:run | `db:seed:run {name} {--count=10} {--tenant=} {--reason=} {--apply}` | application | True | Run a guarded seed. |
| db:seed:journal | `db:seed:journal {id}` | application | False | Inspect one seed journal. |
| db:seed:verify | `db:seed:verify {name}` | application | False | Validate seed environment and safety. |
| db:queries | `db:queries` | none | False | List reusable query definitions. |
| db:query:show | `db:query:show {name}` | none | False | Show one query definition. |
| db:query:explain | `db:query:explain {name}` | application | False | Explain and analyze a query definition. |
| db:query:lint | `db:query:lint {name}` | application | False | Lint a query plan. |
| db:query:benchmark | `db:query:benchmark {name} {--iterations=10}` | application | False | Benchmark a query definition with bounded iterations. |
| db:slow-queries | `db:slow-queries` | application | False | Inspect slow RawMongo command telemetry. |
| db:cache:status | `db:cache:status` | application | False | Inspect RawMongo query-cache and L2 status. |
| db:cache:model | `db:cache:model {model}` | application | False | Inspect one model cache policy. |
| db:cache:invalidate | `db:cache:invalidate {model} {--reason=} {--apply}` | application | True | Invalidate model query-cache generations. |
| db:cache:generations | `db:cache:generations` | application | False | Inspect query-cache generations. |
| db:observers | `db:observers` | application | False | List model observers. |
| db:events | `db:events {model?}` | application | False | List model event contracts. |
| db:uow:doctor | `db:uow:doctor` | application | False | Diagnose RawMongo Unit of Work services. |
| db:outbox:status | `db:outbox:status` | application | False | Inspect RawMongo/Events outbox status. |
| db:outbox:failed | `db:outbox:failed` | application | False | List failed outbox entries. |
| db:outbox:replay | `db:outbox:replay {id} {--reason=} {--apply}` | application | True | Replay one failed outbox entry. |
| db:outbox:work | `db:outbox:work {--once}` | application | False | Run the explicit Data outbox worker. |
| db:manifest:build | `db:manifest:build {--write} {--refresh}` | none | False | Compile the deterministic Data Studio manifest. |
| db:manifest:verify | `db:manifest:verify {--required}` | none | False | Verify the stored Data Studio manifest. |
| db:manifest:diff | `db:manifest:diff` | none | False | Compare stored and current Data Studio manifests. |
| db:manifest:fingerprint | `db:manifest:fingerprint` | none | False | Print the current Data Studio build fingerprint. |
| db:optimize | `db:optimize` | none | False | Validate and persist the production Data Studio manifest. |
| db:stories | `db:stories {subject?}` | none | False | List deterministic data stories. |
| db:story:show | `db:story:show {subject} {story=default}` | none | False | Show one deterministic data story. |
| db:scenario | `db:scenario {subject} {story=default}` | none | False | Run a deterministic data scenario. |
| db:snapshots | `db:snapshots {subject} {story=default} {--update}` | none | False | Compare or update a data snapshot. |
| db:config | `db:config` | none | False | Print redacted Data Studio configuration. |
| db:connections | `db:connections` | application | False | Inspect RawMongo connections. |
| db:topology | `db:topology` | application | False | Inspect RawMongo topology. |
| db:pool | `db:pool` | application | False | Inspect RawMongo connection-pool state. |
| db:clear | `db:clear {--reason=} {--apply}` | application | True | Clear Data Studio preview and snapshot caches. |
| db:studio | `db:studio {--host=127.0.0.1} {--port=0} {--token=}` | application | False | Start the explicit token-protected local Data Studio. |

## Command safety contract

- Generation and inspection commands use boot profile `none` or finite application boot and must not start HTTP, WebSocket, TCP, UDP, Studio, workers, subscribers, or watchers.
- Commands marked destructive are subject to the Console destructive-confirmation middleware and RawMongo destructive-intent policy.
- JSON output must remain machine-readable; diagnostics should be written to structured output rather than mixed into stdout.
- Migration, schema synchronization, backfill, seed, and Studio mutation commands require explicit environment and ownership review before production use.