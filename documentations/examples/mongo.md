Improve this prompt for the best outcome of our rawmongo module examples and full usages : Provide full usage examples of our rawmongo module (rawnode-rawmongo) with source rawnode-src-rawmongo-full-code.txt and others rawnode-src-bson-full-code.txt, etc from very basic to advanced production grade  and enterprise  level.


 Here is .env.dev/41-live-rawmongo.env:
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

