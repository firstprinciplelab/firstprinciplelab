I have also been thinking: We have a powerful cache (rawnode-cache) with source : rawnode-src-cache-full-code.txt and others: rawnode-src-redis-full-code.txt, rawnode-src-config-full-code.txt, rawnode-src-dotenv-full-code.txt, rawnode-src-bson-full-code.txt, rawnode-src-rawmongo-full-code.txt, rawnode-src-events-full-code.txt,rawnode-src-fs-full-code.txt, etc. Is possible to implement production grade and enterprise cache commands : so that we create caches, local caches, global caches, entire system caches,  (redis if needed), observer, events, validations, etc  (specific cache etc . with variables, etc), etc. Please be as creative as your wish. Is it possible? If yes: it is even worth it/needed?


 Here is: 
 .env.d/81-config.env:
 # =============================================================================
# RawNode ConfigServiceProvider
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

# =============================================================================
# RawNode ConfigServiceProvider — local development profile
# =============================================================================
# Insert this block after the Application section of .env.
# It contains no application credentials.

RAWNODE_CONFIG_PROVIDER_ENABLED=true
RAWNODE_CONFIG_PROFILE=compat
RAWNODE_CONFIG_DIRS=config,app/config
RAWNODE_CONFIG_REQUIRE_CONFIG_DIR=false
RAWNODE_CONFIG_ALLOW_EXTERNAL_DIRS=false
RAWNODE_CONFIG_EXTERNAL_DIR_POLICY=error

# Source-file boot for local development.
RAWNODE_CONFIG_BOOT_MODE=files
RAWNODE_CONFIG_WATCH=true
RAWNODE_CONFIG_WATCH_PERSISTENT=false
RAWNODE_CONFIG_DEBOUNCE_MS=100
RAWNODE_CONFIG_ALLOW_JS=true
RAWNODE_CONFIG_FILENAME_NAMESPACE=true

# Only RAWNODE__FOO__BAR-style variables become config paths such as foo.bar.
RAWNODE_CONFIG_ENV_OVERLAY=true
RAWNODE_CONFIG_ENV_PREFIX=RAWNODE__
RAWNODE_CONFIG_ENV_DELIMITER=__
RAWNODE_CONFIG_ENV_OVERRIDE=false

# Mutability and code execution remain opt-in.
RAWNODE_CONFIG_RUNTIME_MUTATION=false
RAWNODE_CONFIG_ENABLE_EVAL=false
RAWNODE_CONFIG_RESOLVE_SECRETS_ON_BOOT=false

# Provider lifecycle and policy.
RAWNODE_CONFIG_PROVIDER_POLICY_MODE=warn
RAWNODE_CONFIG_PROVIDER_FAIL_FAST=true
RAWNODE_CONFIG_PROVIDER_HEALTH_CHECK_ON_BOOT=true
RAWNODE_CONFIG_PROVIDER_HEALTH_TIMEOUT_MS=2000
RAWNODE_CONFIG_PROVIDER_BOOT_TIMEOUT_MS=30000
RAWNODE_CONFIG_PROVIDER_CLOSE_TIMEOUT_MS=10000
RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY=true
RAWNODE_CONFIG_FREEZE_ON_BOOT=false

# Framework integrations.
RAWNODE_CONFIG_PROVIDER_READINESS=true
RAWNODE_CONFIG_PROVIDER_READINESS_CRITICAL=true
RAWNODE_CONFIG_PROVIDER_COMMANDS=true
RAWNODE_CONFIG_COMMAND_ALLOW_REVEAL=false
RAWNODE_CONFIG_GLOBAL_HELPER=true
RAWNODE_CONFIG_GLOBAL_REPLACE=true
RAWNODE_CONFIG_ATTACH_TO_REQUEST=true
RAWNODE_CONFIG_TRUST_REQUEST_OVERRIDES=false

# Diagnostics and bounded validation.
RAWNODE_CONFIG_LOG_RELOADS=true
RAWNODE_CONFIG_INCLUDE_STACK_IN_DEVELOPMENT=false
RAWNODE_CONFIG_METRICS_PREFIX=rawnode_config_provider
RAWNODE_CONFIG_REDACT_DIFF=true
RAWNODE_CONFIG_MAX_BYTES=33554432
RAWNODE_CONFIG_MAX_FILE_BYTES=8388608
RAWNODE_CONFIG_MAX_DEPTH=128
RAWNODE_CONFIG_MAX_KEYS=100000
RAWNODE_CONFIG_MAX_VALIDATION_ERRORS=250
RAWNODE_CONFIG_VALIDATION_WORKERS=1
RAWNODE_CONFIG_VALIDATION_MAX_QUEUED=128
RAWNODE_CONFIG_VALIDATION_TIMEOUT_MS=30000

# Local development keeps the existing environment audit advisory/off.
# Enable the strict settings in the production block after rotating disclosed secrets.
RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT=false
RAWNODE_CONFIG_ENV_DUPLICATE_POLICY=warn

# Optional enterprise facilities remain disabled locally.
RAWNODE_CONFIG_LKG_ENABLED=false
RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE=false
RAWNODE_CONFIG_DISTRIBUTED_ENABLED=false



=============================================================================
# Production overrides — uncomment in the production deployment environment
# =============================================================================
# APP_ENV=production
# NODE_ENV=production
# APP_DEBUG=false
#
# RAWNODE_CONFIG_PROFILE=production
# RAWNODE_CONFIG_BOOT_MODE=snapshot-required
# RAWNODE_CONFIG_SNAPSHOT_PATH=storage/framework/config/app.snapshot.json
# RAWNODE_CONFIG_SNAPSHOT_VERIFY_MANIFEST=true
# RAWNODE_CONFIG_SNAPSHOT_REQUIRE_SIGNATURE=true
# RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY=${CONFIG_SNAPSHOT_HMAC_KEY}
# RAWNODE_CONFIG_SNAPSHOT_ALLOW_EXECUTABLE=false
# RAWNODE_CONFIG_SNAPSHOT_ALLOW_EXTERNAL=false
# RAWNODE_CONFIG_SNAPSHOT_ALLOW_REDACTED=false
# RAWNODE_CONFIG_WATCH=false
# RAWNODE_CONFIG_ALLOW_JS=false
# RAWNODE_CONFIG_PROVIDER_POLICY_MODE=enforce
# RAWNODE_CONFIG_FREEZE_ON_BOOT=true
# RAWNODE_CONFIG_RUNTIME_MUTATION=false
# RAWNODE_CONFIG_ENABLE_EVAL=false
#
# RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT=true
# RAWNODE_CONFIG_ENV_AUDIT_FAIL_ON_ERROR=true
# RAWNODE_CONFIG_ENV_AUDIT_FAIL_ON_WARNING=true
# RAWNODE_CONFIG_ENV_DUPLICATE_POLICY=reject
# RAWNODE_CONFIG_COMMAND_ALLOW_REVEAL=false
#
# RAWNODE_CONFIG_LKG_ENABLED=true
# RAWNODE_CONFIG_LKG_PATH=storage/framework/config/last-known-good.json
# RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE=true
# RAWNODE_CONFIG_LKG_HMAC_KEY=${CONFIG_LKG_HMAC_KEY}
# RAWNODE_CONFIG_LKG_FSYNC=true
#
# RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE=true
# RAWNODE_CONFIG_PATCH_REQUIRE_NONCE=true
# RAWNODE_CONFIG_PATCH_REQUIRE_BASE_HASH=true
# RAWNODE_CONFIG_PATCH_REQUIRE_SEQUENCE=true
# RAWNODE_CONFIG_PATCH_HMAC_KEY=${CONFIG_PATCH_HMAC_KEY}
#
# RAWNODE_CONFIG_DISTRIBUTED_ENABLED=true
# RAWNODE_CONFIG_DISTRIBUTED_REQUIRED=true
# RAWNODE_CONFIG_DISTRIBUTED_TRANSPORT=redis
# RAWNODE_CONFIG_DISTRIBUTED_CHANNEL=rawnode:config:rollout
# RAWNODE_CONFIG_DISTRIBUTED_POLICY=all
# RAWNODE_CONFIG_DISTRIBUTED_TIMEOUT_MS=15000

 .env.d/10-mongo.env:
 # =============================================================================
# RawMongo / MongoDB
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

# =============================================================================
# RawMongo / MongoDB — RawNode local enterprise profile
# MONGO_FAIL_FAST stays true because Editor marks Mongo as a required durable dependency.
# Keep this block only once in .env; later duplicate keys override earlier ones.
# =============================================================================

DB_CONNECTION=mongodb
DB_HOST=127.0.0.1
DB_PORT=27017
DB_NAME=rawnode
DB_USER=

# Prefer a secret-injected URI in production. Do not commit credentials.
# MONGO_URI=mongodb://user:password@mongo-1:27017,mongo-2:27017/rawnode?replicaSet=rs0

MONGO_ENABLED=true
MONGO_PROFILE=compat
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true
MONGO_BOOT_SUMMARY=true
MONGO_READY_TIMEOUT_MS=15000
MONGO_SHUTDOWN_TIMEOUT_MS=5000
MONGO_BOOT_CONCURRENCY=4
MONGO_SHUTDOWN_CONCURRENCY=4

# Pool
MONGO_MIN_POOL_SIZE=2
MONGO_MAX_POOL_SIZE=20
MONGO_MAX_CONNECTING=4
MONGO_WAIT_QUEUE_TIMEOUT_MS=5000
MONGO_MAX_IDLE_TIME_MS=0

# Operation/topology deadlines
MONGO_SERVER_SELECTION_TIMEOUT_MS=30000
MONGO_CONNECT_TIMEOUT_MS=10000
MONGO_HANDSHAKE_TIMEOUT_MS=10000
MONGO_AUTH_TIMEOUT_MS=15000
MONGO_SOCKET_TIMEOUT_MS=0
MONGO_HEARTBEAT_FREQUENCY_MS=10000
MONGO_LOCAL_THRESHOLD_MS=15

# Retries. Enable retryable reads/writes after running your replica-set/live matrix.
MONGO_RETRY_READS=false
MONGO_RETRY_WRITES=false
MONGO_RETRY_ATTEMPTS=0
MONGO_RETRY_BASE_DELAY_MS=25
MONGO_RETRY_MAX_DELAY_MS=1000
MONGO_RETRY_JITTER=0.2

# Observability and redaction
MONGO_OBSERVABILITY=true
MONGO_METRICS=true
MONGO_METRICS_PREFIX=rawnode_mongo
MONGO_EMIT_EVENTS=false
MONGO_LOG_COMMANDS=false
MONGO_LOG_SLOW_COMMANDS=true
MONGO_LOG_COMMAND_FAILURES=true
MONGO_INCLUDE_STACK_IN_DEVELOPMENT=false
MONGO_SLOW_COMMAND_MS=250
MONGO_REDACT_COMMANDS=true
MONGO_REDACT_FIELDS=password,pass,pwd,secret,token,accessToken,refreshToken,authorization,apiKey,api_key,privateKey,certificate,cert,ca,pfx,passphrase

# Readiness/liveness
MONGO_HEALTH_CHECK_ON_BOOT=true
MONGO_HEALTH_PING=true
MONGO_HEALTH_TIMEOUT_MS=5000
MONGO_CONNECT_ON_READINESS=true
MONGO_HEALTH_INCLUDE_OPTIONAL=false

# RawNode integrations
MONGO_CACHE_ENABLED=true
MONGO_CACHE_REQUIRED=false
MONGO_CACHE_BINDING=cache
MONGO_CACHE_PREFIX=rawmongo:qcache
MONGO_CACHE_STALE_SECONDS=30
MONGO_CACHE_NEGATIVE_TTL_SECONDS=15

MONGO_VALIDATOR_ENABLED=true
MONGO_VALIDATOR_REQUIRED=false
MONGO_VALIDATOR_BINDING=validator.manager
MONGO_VALIDATOR_EXTENSION=rawnode
MONGO_VALIDATOR_DEFAULT=false
MONGO_VALIDATOR_SCHEMA_DIALECT=rawmongo
MONGO_VALIDATOR_PRESERVE_NATIVE=true

MONGO_COMMANDS_ENABLED=true
MONGO_DOCTOR_COMMAND=true
MONGO_LIFECYCLE_COMMANDS=true
MONGO_MIGRATION_COMMANDS=true
MONGO_MIGRATIONS_PATH=database/migrations

# Request context is application-controlled by default. Do not trust tenant or
# connection headers directly unless a trusted proxy/auth middleware rewrites them.
MONGO_CONTEXT_ATTACH_TO_REQUEST=true
MONGO_TRUST_CONNECTION_HEADER=false
MONGO_TRUST_TENANT_HEADER=false


#-----------------------------------------------------------------------------
# Development-only degraded boot (do not use for enterprise/production traffic)
# -----------------------------------------------------------------------------
# MONGO_FAIL_FAST=false
# EDITOR_FAIL_FAST=false
# EDITOR_HEALTH_CHECK_ON_BOOT=false
# EDITOR_OUTBOX_WORKER=false
# EDITOR_REALTIME=false

.env.d/11-bson.env:# =============================================================================
# RawNode BSON
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.


BSON_ENABLED=true
BSON_PROFILE=compat
BSON_FAIL_FAST=false
BSON_FREEZE_ON_BOOT=false
BSON_WORKERS=false
BSON_RAWMONGO_PROFILE=rawmongo


#Recommended production overrides are:
# BSON_PROFILE=production
# BSON_FAIL_FAST=true
# BSON_FREEZE_ON_BOOT=true
# BSON_METRICS_SAMPLE_RATE=0.01
# BSON_RAWMONGO_PROFILE=rawmongo

,

 .env.d/12-redis.env:# =============================================================================
# RawNode Redis
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

,
 .env.d/12-cache.env:# =============================================================================
# RawNode Cache — Enterprise Development Profile
# Replace the existing Cache section in .env with this block.
# Redis remains optional/off for local development; the full L1 enterprise
# provider, health, diagnostics, commands, tags, scopes and integrations remain active.
# =============================================================================

# Core identity and compatibility
CACHE_PROFILE=enterprise
CACHE_STORE=app
CACHE_PREFIX=mama_africa_vip:development:cache
CACHE_KEY_PREFIX=rncache

# Redis ownership and readiness
CACHE_REDIS_ENABLED=false
CACHE_REDIS_REQUIRED=false
CACHE_REDIS_REUSE=true
CACHE_REDIS_BINDING=redis.cache
CACHE_REDIS_READY_TIMEOUT_MS=5000
CACHE_REDIS_HOST=127.0.0.1
CACHE_REDIS_PORT=6379
CACHE_REDIS_DB=0

# Versioned physical keys and scan-free generations
CACHE_KEY_VERSIONING=true
CACHE_LEGACY_KEY_FALLBACK=true
CACHE_LEGACY_KEY_READ_REPAIR=true
CACHE_EPOCH_PREFIX=__rncache:epoch
CACHE_EPOCH_LOCAL_MAX=100000
CACHE_EPOCH_LOCAL_TTL_MS=60000
CACHE_TAG_PREFIX=__rncache:tag
CACHE_TAG_LOCAL_MAX=100000
CACHE_TAG_LOCAL_TTL_MS=300000

# Distributed invalidation (enable with Redis)
CACHE_INVALIDATION=false
CACHE_INVALIDATION_REQUIRED=false
CACHE_INVALIDATION_FAIL_FAST=false
CACHE_INVALIDATION_CHANNEL=rawnode:cache:invalidate
CACHE_INVALIDATION_NAMESPACE=mama_africa_vip:development
CACHE_INVALIDATION_START_TIMEOUT_MS=5000
CACHE_INVALIDATION_MAX_BYTES=262144
CACHE_INVALIDATION_MESSAGE_TTL_MS=300000
CACHE_INVALIDATION_MAX_HANDLERS=1000
CACHE_INVALIDATION_MAX_PENDING=10000
CACHE_INVALIDATION_SEEN_MAX=10000
CACHE_INVALIDATION_JOURNAL=false
CACHE_INVALIDATION_REPLAY_ON_START=true
CACHE_INVALIDATION_REPLAY_LATEST=true
CACHE_INVALIDATION_REPLAY_COUNT=1000

# Non-blocking TTL engine
CACHE_TTL_ENGINE=wheel
CACHE_TTL_BUDGET_MS=4
CACHE_TTL_MAX_PER_TICK=1000
CACHE_TTL_COMPACT_FACTOR=3
CACHE_TTL_JITTER=5%
CACHE_TTL_WHEEL_TICK_MS=100
CACHE_TTL_WHEEL_SIZE=1024
CACHE_TTL_WHEEL_OVERFLOW_SIZE=4096
CACHE_TTL_WHEEL_POOL_MAX=16384
CACHE_TTL_WHEEL_POOL_PREALLOC=0
CACHE_TTL_WHEEL_CASCADE_BURST=64
CACHE_TTL_WHEEL_EXPIRE_BURST=32
CACHE_TTL_WHEEL_CATCHUP_TICKS=256

# Memory policies
CACHE_LRU_POOL_MAX=16384
CACHE_LFU_MAX_FREQUENCY=1000000
CACHE_LFU_AGING_INTERVAL=100000
CACHE_MEMORY_PRESSURE=false
CACHE_MEMORY_HEAP_HIGH_RATIO=0.85
CACHE_MEMORY_TARGET_RATIO=0.75
CACHE_MEMORY_TRIM_BUDGET_MS=4
CACHE_MEMORY_TRIM_MAX_PER_SLICE=256
CACHE_MEMORY_TRIM_COOLDOWN_MS=1000
CACHE_MEMORY_TRIM_MIN_ENTRIES=128
CACHE_MEMORY_SAMPLE_WRITES=1024

# Serialization and envelope migration
CACHE_ENVELOPE_WRITE_VERSION=2
CACHE_READ_LEGACY=true
CACHE_ENVELOPE_READ_REPAIR=true
CACHE_SERIALIZATION_UNSUPPORTED=l1-only
CACHE_SERIALIZATION_CHECKSUM=false
CACHE_SERIALIZATION_MAX_BYTES=16777216

# Bounded single-flight producers
CACHE_INFLIGHT_MAX=10000
CACHE_INFLIGHT_WAITERS_MAX=10000
CACHE_INFLIGHT_TIMEOUT_MS=30000
CACHE_INFLIGHT_CANCEL_ON_CLOSE=true

# Ordered Redis L2 write-behind (dormant while Redis is disabled)
CACHE_L2_WRITE_MODE=async
CACHE_L2_MAX_PENDING_WRITES=10000
CACHE_L2_MAX_PENDING_BYTES=67108864
CACHE_L2_OVERFLOW=drop-oldest
CACHE_L2_BATCH_SIZE=256
CACHE_L2_COALESCE=true
CACHE_L2_PRIORITY_DELETES=true
CACHE_L2_RETRY_MAX=2
CACHE_L2_RETRY_BASE_MS=25
CACHE_L2_RETRY_MAX_MS=1000
CACHE_L2_CIRCUIT_BREAKER=true
CACHE_L2_CIRCUIT_FAILURES=3
CACHE_L2_CIRCUIT_OPEN_MS=2000
CACHE_L2_CIRCUIT_HALF_OPEN=1
CACHE_L2_SHUTDOWN_TIMEOUT_MS=5000

# L2 protection and worker offload
CACHE_ENCRYPTION_ENABLED=false
CACHE_CODEC_WORKERS=false
CACHE_CODEC_WORKER_SIZE=1
CACHE_CODEC_WORKER_THRESHOLD_BYTES=65536
CACHE_CODEC_WORKER_MAX_QUEUED=64
CACHE_CODEC_WORKER_MAX_QUEUED_BYTES=67108864
CACHE_CODEC_WORKER_TIMEOUT_MS=30000
CACHE_CODEC_WORKER_CLOSE_TIMEOUT_MS=5000
CACHE_CODEC_WORKER_OVERFLOW=sync
CACHE_CODEC_WORKER_RESPAWN=true

# Metrics, diagnostics and lifecycle
CACHE_METRICS=true
CACHE_METRICS_PREFIX=rawnode_cache
CACHE_METRICS_HISTORY=512
CACHE_FLIGHT_RECORDER=true
CACHE_FLIGHT_RECORDER_LIMIT=256
CACHE_FLIGHT_RECORDER_KEY_BYTES=96
CACHE_EMIT_EVENTS=true
CACHE_LOG_ERRORS=true
CACHE_LOG_REDIS=false
CACHE_BOOT_SUMMARY=true
CACHE_INCLUDE_STACK=true
CACHE_AUTO_UNREF=true
CACHE_FAIL_WHEN_CLOSED=true
CACHE_CLOSE_TIMEOUT_MS=5000

# Provider orchestration
CACHE_EAGER_DEFAULT=true
CACHE_EAGER_STORES=app,views,auth,rateLimit
CACHE_REQUIRED_STORES=app
CACHE_BOOT_CONCURRENCY=4
CACHE_WARM_ON_BOOT=false
CACHE_WARM_CONCURRENCY=4
CACHE_WARM_FAIL_FAST=false
CACHE_HEALTH_CHECK_ON_BOOT=true
CACHE_FAIL_FAST=true
CACHE_FREEZE_EXTENSIONS=false

# Health and readiness
CACHE_HEALTH_ENABLED=true
CACHE_HEALTH_CRITICAL=false
CACHE_HEALTH_HEARTBEAT_MS=0
CACHE_HEALTH_TIMEOUT_MS=5000
CACHE_HEALTH_FAIL_ON_DEGRADED=false
CACHE_HEALTH_STORES=app
CACHE_HEALTH_EMIT_EVERY_SAMPLE=false

# Console and framework integrations
CACHE_COMMANDS_ENABLED=true
CACHE_VIEW_HELPERS=true
CACHE_VIEW_FRAGMENTS=true
CACHE_VIEW_REQUIRED=false
CACHE_VIEW_FRAGMENT_TTL=5m
CACHE_VIEW_FRAGMENT_MAX_BYTES=2097152
CACHE_VIEW_DIRECTIVES=true
CACHE_ROUTE_HELPERS=true
CACHE_ROUTE_REQUIRED=false
CACHE_ROUTE_TTL=30s
CACHE_ROUTE_MAX_BODY_BYTES=2097152
CACHE_ROUTE_ALLOW_AUTHENTICATED=false
CACHE_ROUTE_ALLOW_COOKIES=false
CACHE_ROUTE_ALLOW_PRIVATE=false
CACHE_ROUTE_ALLOW_SET_COOKIE=false
CACHE_MODEL_WIRING=true
CACHE_MODEL_REQUIRED=false
CACHE_MODEL_STORE=app
CACHE_MODEL_TTL=5m
CACHE_MODEL_QUERY_TTL=1m
CACHE_MODEL_NEGATIVE_TTL=30s

# Named stores
CACHE_APP_TTL=10m
CACHE_APP_MAX_ITEMS=50000
CACHE_APP_MAX_SIZE=67108864
CACHE_APP_MAX_VALUE_BYTES=16777216
CACHE_APP_POLICY=lru
CACHE_APP_STALE_FOR=1m
CACHE_APP_REDIS_ENABLED=false

CACHE_SESSIONS_TTL=7d
CACHE_SESSIONS_MAX_ITEMS=100000
CACHE_SESSIONS_MAX_SIZE=134217728
CACHE_SESSIONS_REDIS_ENABLED=false

CACHE_VIEWS_TTL=0
CACHE_VIEWS_MAX_ITEMS=5000
CACHE_VIEWS_MAX_SIZE=67108864
CACHE_VIEWS_REDIS_ENABLED=false

CACHE_AUTH_TTL=5m
CACHE_AUTH_MAX_ITEMS=25000
CACHE_AUTH_MAX_SIZE=67108864
CACHE_AUTH_REDIS_ENABLED=false

CACHE_RATELIMIT_TTL=1m
CACHE_RATELIMIT_MAX_ITEMS=250000
CACHE_RATELIMIT_MAX_SIZE=67108864
CACHE_RATELIMIT_REDIS_ENABLED=false  
 .env.d/70-faker-fs.env: # =============================================================================
# Faker and filesystem integration
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

# -----------------------------------------------------------------------------
# Faker / Seed Data
# -----------------------------------------------------------------------------

FAKER_LOCALE=en
FAKER_FALLBACK_LOCALE=en
FAKER_SEED=mama-africa-dev-fixtures
FAKER_MODE=deterministic
FAKER_ALLOW_SENSITIVE=false
FAKER_SYNTHETIC_MARKERS=true

FAKER_CACHE_MAX_ITEMS=1000
FAKER_CACHE_MAX_BYTES=16777216
FAKER_CACHE_TTL_MS=0
FAKER_MEMO_PREFIX=rawnode:faker:memo:

FAKER_UNIQUE_DRIVER=memory
FAKER_UNIQUE_PREFIX=rawnode:faker:unique:
FAKER_UNIQUE_TTL_MS=86400000
FAKER_UNIQUE_MAX_RETRIES=100
FAKER_UNIQUE_MAX_ITEMS=1000000

FAKER_METRICS=true
FAKER_METRICS_PREFIX=rawnode_faker
FAKER_SLOW_MS=25
FAKER_EVENT_HISTORY=100

FAKER_STREAM_HIGH_WATER_MARK=16
FAKER_STREAM_BUDGET_MS=4
FAKER_STREAM_MAX_PER_SLICE=1000

FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FS_LINK_CREATE_SOURCE=true

 .env.d/05-events.env: 
 # =============================================================================
# RawNode Events and Redis event bridge
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

# =============================================================================
# RawNode Events — production profile
# =============================================================================

EVENTS_ENABLED=true
EVENTS_PROFILE=production

# Provider lifecycle
EVENTS_FAIL_FAST=true
EVENTS_STRICT_CONFIG=true
EVENTS_BOOT_SUMMARY=true
EVENTS_HEALTH_CHECK_ON_BOOT=true
EVENTS_DOCTOR_ON_BOOT=true
EVENTS_DOCTOR_FAIL_FAST=true
EVENTS_ROLLBACK_ON_BOOT_FAILURE=true

# Freeze listener/contract/codec registration after boot
EVENTS_DYNAMIC_REGISTRATION=true
EVENTS_FREEZE_LISTENERS=false
EVENTS_DUPLICATE_LISTENERS=error

# Listener bounds
EVENTS_MAX_LISTENERS_PER_EVENT=5000
EVENTS_MAX_LISTENERS_TOTAL=100000
EVENTS_MAX_PATTERNS=10000
EVENTS_MAX_LISTENERS_PER_PATTERN=1000
EVENTS_MAX_ANY_LISTENERS=1000
EVENTS_PLAN_CACHE=4096

# Replay history
EVENTS_HISTORY_PER_EVENT=200
EVENTS_HISTORY_EVENT_NAMES=1024
EVENTS_HISTORY_ENTRIES=100000
EVENTS_HISTORY_BYTES=67108864
EVENTS_HISTORY_PAYLOAD_BYTES=262144
EVENTS_HISTORY_TTL_MS=3600000
EVENTS_HISTORY_MODE=shallow
EVENTS_HISTORY_ALLOW=user:**,billing:**,inventory:**
EVENTS_HISTORY_DENY=internal:**,auth:credentials:**

# Deferred dispatch
EVENTS_DEFERRED_MAX_ITEMS=100000
EVENTS_DEFERRED_MAX_BYTES=67108864
EVENTS_DEFERRED_CONCURRENCY=32
EVENTS_DEFERRED_BUDGET_MS=4
EVENTS_DEFERRED_MAX_PER_SLICE=256
EVENTS_DEFERRED_OVERFLOW=drop-oldest

# Security
EVENTS_STRICT_NAMES=true
EVENTS_BLOCK_CONTROL_CHARS=true
EVENTS_MAX_NAME_BYTES=512
EVENTS_MAX_SEGMENTS=32
EVENTS_MAX_PATTERN_BYTES=4096
EVENTS_MAX_PAYLOAD_BYTES=16777216
EVENTS_MAX_CONTEXT_BYTES=65536

# Execution
EVENTS_ERROR_POLICY=isolate
EVENTS_CONTRACT_AUTO_VALIDATE=true
EVENTS_CONTEXT=true

# Observability
EVENTS_METRICS=true
EVENTS_METRICS_PREFIX=rawnode_events
EVENTS_METRICS_SERIES=2048
EVENTS_SLOW_MS=25
EVENTS_DIAGNOSTICS=false

# Shutdown
EVENTS_SHUTDOWN_TIMEOUT_MS=30000
EVENTS_PROVIDER_CLOSE_TIMEOUT_MS=35000
EVENTS_FORCE_SHUTDOWN_TIMEOUT=true

# AXIOS_CONTEXT_BAGGAGE=true
# AXIOS_CONTEXT_TENANT=true
# AXIOS_CONTEXT_TRUSTED_CLIENTS=internal,payments


# AXIOS_RAWNODE_CACHE_ADAPTER=false
# AXIOS_RAWNODE_CACHE_REQUIRED=false
# AXIOS_CACHE_BINDING=cache
# AXIOS_CACHE_PREFIX=mama_africa_vip:development:http:



# =============================================================================
# RawNode Events — production profile
# =============================================================================

# EVENTS_ENABLED=true
# EVENTS_PROFILE=production

# # Provider lifecycle
# EVENTS_FAIL_FAST=true
# EVENTS_STRICT_CONFIG=true
# EVENTS_BOOT_SUMMARY=true
# EVENTS_HEALTH_CHECK_ON_BOOT=true
# EVENTS_DOCTOR_ON_BOOT=true
# EVENTS_DOCTOR_FAIL_FAST=true
# EVENTS_ROLLBACK_ON_BOOT_FAILURE=true

# # Freeze listener/contract/codec registration after boot
# EVENTS_DYNAMIC_REGISTRATION=false
# EVENTS_FREEZE_LISTENERS=true
# EVENTS_DUPLICATE_LISTENERS=error



# EVENTS_ENABLED=true

# # Local Foundation applications continue registering framework listeners while
# # providers boot. Production-style freezing must happen only after the complete
# # provider graph has finished booting.
# EVENTS_PROFILE=compat

# # Provider lifecycle
# EVENTS_FAIL_FAST=true
# EVENTS_STRICT_CONFIG=false
# EVENTS_BOOT_SUMMARY=true
# EVENTS_HEALTH_CHECK_ON_BOOT=true
# EVENTS_DOCTOR_ON_BOOT=true
# EVENTS_DOCTOR_FAIL_FAST=false
# EVENTS_ROLLBACK_ON_BOOT_FAILURE=true

# # Keep registrations mutable throughout application/provider boot.
# EVENTS_DYNAMIC_REGISTRATION=true
# EVENTS_FREEZE_LISTENERS=false

# # Duplicate detection can remain strict.
# EVENTS_DUPLICATE_LISTENERS=error

# # Listener bounds
# EVENTS_MAX_LISTENERS_PER_EVENT=5000
# EVENTS_MAX_LISTENERS_TOTAL=100000
# EVENTS_MAX_PATTERNS=10000
# EVENTS_MAX_LISTENERS_PER_PATTERN=1000
# EVENTS_MAX_ANY_LISTENERS=1000
# EVENTS_PLAN_CACHE=4096

# # Replay history
# EVENTS_HISTORY_PER_EVENT=200
# EVENTS_HISTORY_EVENT_NAMES=1024
# EVENTS_HISTORY_ENTRIES=100000
# EVENTS_HISTORY_BYTES=67108864
# EVENTS_HISTORY_PAYLOAD_BYTES=262144
# EVENTS_HISTORY_TTL_MS=3600000
# EVENTS_HISTORY_MODE=shallow
# EVENTS_HISTORY_ALLOW=user:**,billing:**,inventory:**
# EVENTS_HISTORY_DENY=internal:**,auth:credentials:**

# # Deferred dispatch
# EVENTS_DEFERRED_MAX_ITEMS=100000
# EVENTS_DEFERRED_MAX_BYTES=67108864
# EVENTS_DEFERRED_CONCURRENCY=32
# EVENTS_DEFERRED_BUDGET_MS=4
# EVENTS_DEFERRED_MAX_PER_SLICE=256
# EVENTS_DEFERRED_OVERFLOW=drop-oldest

# # Security
# EVENTS_STRICT_NAMES=true
# EVENTS_BLOCK_CONTROL_CHARS=true
# EVENTS_MAX_NAME_BYTES=512
# EVENTS_MAX_SEGMENTS=32
# EVENTS_MAX_PATTERN_BYTES=4096
# EVENTS_MAX_PAYLOAD_BYTES=16777216
# EVENTS_MAX_CONTEXT_BYTES=65536

# # Execution
# EVENTS_ERROR_POLICY=isolate
# EVENTS_CONTRACT_AUTO_VALIDATE=true
# EVENTS_CONTEXT=true

# # Observability
# EVENTS_METRICS=true
# EVENTS_METRICS_PREFIX=rawnode_events
# EVENTS_METRICS_SERIES=2048
# EVENTS_SLOW_MS=25
# EVENTS_DIAGNOSTICS=false

# # Shutdown
# EVENTS_SHUTDOWN_TIMEOUT_MS=30000
# EVENTS_PROVIDER_CLOSE_TIMEOUT_MS=35000
# EVENTS_FORCE_SHUTDOWN_TIMEOUT=true




# =============================================================================
# Redis Events Bridge
# =============================================================================

# EVENTS_REDIS=true
# EVENTS_REDIS_REQUIRED=true
# Enable locally only when Redis is running and the bridge is being exercised.
EVENTS_REDIS=false
EVENTS_REDIS_REQUIRED=false

EVENTS_REDIS_CHANNEL=rawnode:events
EVENTS_REDIS_NAMESPACE=mama-africa-vip

EVENTS_REDIS_ALLOW=user:**,billing:**,inventory:**
EVENTS_REDIS_DENY=internal:**,container:**,http:**,ws:**,tcp:**,udp:**

EVENTS_REDIS_CONNECT_TIMEOUT_MS=10000
EVENTS_REDIS_PUBLISH_TIMEOUT_MS=5000

EVENTS_REDIS_PACKET_BYTES=1048576
EVENTS_REDIS_NAME_BYTES=512
EVENTS_REDIS_MAX_ARGS=128

EVENTS_REDIS_QUEUE_ITEMS=10000
EVENTS_REDIS_QUEUE_BYTES=16777216
EVENTS_REDIS_OVERFLOW=drop-oldest
EVENTS_REDIS_QUEUE_ATTEMPTS=3

EVENTS_REDIS_SEEN_ITEMS=50000
EVENTS_REDIS_SEEN_TTL_MS=60000

EVENTS_REDIS_PROTOCOL_VERSION=2
EVENTS_REDIS_ACCEPT_UNSIGNED_V1=false
EVENTS_REDIS_TTL_MS=60000
EVENTS_REDIS_MAX_HOPS=4
EVENTS_REDIS_CLOCK_SKEW_MS=30000


