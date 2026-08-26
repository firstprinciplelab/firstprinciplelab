I have also been thinking: We have a powerful phone (rawnode-phone) rawnode-src-phone-full-code.txt together with our rawnode-view (rawnode-src-view-full-code.txt) and others (rawnode-src-events-full-code.txt).  Is possible to implement production grade and enterprise phone commands: so that we create phones, phone views/messages (specific phone views/message, with variables,   etc), etc. I also think our view module also has markdown as well.  Please be as creative as your wish.  Is it possible?  If yes: it is even worth it/needed?



This is also our .env.d/51-payment.env: 

# =============================================================================
# Payments and Stripe
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.


# -----------------------------------------------------------------------------
# RawNode Payment — Local Development / Sandbox
# -----------------------------------------------------------------------------

PAYMENT_ENABLED=true
PAYMENT_REQUIRED=false
PAYMENT_PROFILE=v1
PAYMENT_ENVIRONMENT=sandbox
PAYMENT_PROVIDER=stripe
PAYMENT_EAGER=true
PAYMENT_FAIL_FAST=false
PAYMENT_STRICT_CONFIG=false
PAYMENT_BOOT_SUMMARY=true

# Stripe is disabled until a sandbox key is supplied.
STRIPE_ENABLED=false
STRIPE_API_VERSION=
STRIPE_TIMEOUT_MS=30000
STRIPE_MAX_RESPONSE_BYTES=2097152

# Shared asynchronous HTTP transport.
PAYMENT_TIMEOUT_MS=30000
PAYMENT_CONNECT_TIMEOUT_MS=5000
PAYMENT_MAX_RESPONSE_BYTES=2097152
PAYMENT_MAX_SOCKETS=64
PAYMENT_MAX_FREE_SOCKETS=16
PAYMENT_KEEP_ALIVE_MS=1000
PAYMENT_TLS_MIN_VERSION=TLSv1.2

# Financially safe retry and overload controls.
PAYMENT_MAX_RETRIES=2
PAYMENT_RETRY_BASE_MS=100
PAYMENT_RETRY_MAX_MS=5000
PAYMENT_RETRY_JITTER=0.2
PAYMENT_CIRCUIT_FAILURES=5
PAYMENT_CIRCUIT_RESET_MS=15000
PAYMENT_CIRCUIT_HALF_OPEN=1
PAYMENT_CONCURRENCY=32
PAYMENT_MAX_PENDING=10000

# Local development stores preserve existing behavior.
PAYMENT_STORE=memory
PAYMENT_LEDGER_STORE=memory
PAYMENT_IDEMPOTENCY_STORE=memory
PAYMENT_WEBHOOK_STORE=memory
PAYMENT_OUTBOX_STORE=memory
PAYMENT_ALLOW_MEMORY_STORES=true

PAYMENT_IDEMPOTENCY=true
PAYMENT_IDEMPOTENCY_REQUIRED=false
PAYMENT_IDEMPOTENCY_TTL_MS=86400000
PAYMENT_IDEMPOTENCY_WAIT_MS=60000
PAYMENT_IDEMPOTENCY_PREFIX=rawnode:payment:idempotency:

# Queue worker should normally run in a dedicated worker process.
PAYMENT_QUEUE_DRIVER=memory
PAYMENT_QUEUE_WORKER=false
PAYMENT_QUEUE_STREAM=rawnode:payment:jobs
PAYMENT_QUEUE_DEAD_STREAM=rawnode:payment:jobs:dead
PAYMENT_QUEUE_GROUP=rawnode-payment
PAYMENT_QUEUE_CONCURRENCY=8
PAYMENT_QUEUE_MAX_PENDING=10000
PAYMENT_QUEUE_MAX_BYTES=67108864
PAYMENT_QUEUE_TIMEOUT_MS=60000
PAYMENT_QUEUE_VISIBILITY_MS=60000
PAYMENT_QUEUE_CLAIM_INTERVAL_MS=15000
PAYMENT_QUEUE_MAX_ATTEMPTS=5
PAYMENT_QUEUE_STRICT_RECOVERY=false

# The provider mounts this as a raw-body route before JSON parsing.
PAYMENT_WEBHOOKS=true
PAYMENT_WEBHOOK_PATH=/webhooks/payment/:provider
PAYMENT_WEBHOOK_RAW_ROUTE=true
PAYMENT_WEBHOOK_ROUTE_REQUIRED=false
PAYMENT_WEBHOOK_ROUTE_NAME=payment.webhooks.receive
PAYMENT_WEBHOOK_ROUTE_COLLISION=skip
PAYMENT_WEBHOOK_TOLERANCE=300
PAYMENT_WEBHOOK_MAX_BYTES=2097152
PAYMENT_WEBHOOK_ASYNC=false
PAYMENT_WEBHOOK_MAX_ATTEMPTS=5
PAYMENT_WEBHOOK_LEASE_MS=300000
PAYMENT_REQUIRE_WEBHOOK_SECRETS=false

PAYMENT_LEDGER=true
PAYMENT_OUTBOX=false
PAYMENT_OUTBOX_AUTOSTART=false
PAYMENT_OUTBOX_EVENTS=false
PAYMENT_EVENTS_REDIS=false
PAYMENT_EVENT_CHANNEL_PREFIX=rawnode:payment:
PAYMENT_LISTENER_ERRORS=isolate
PAYMENT_AUDIT=true
PAYMENT_METRICS=true
PAYMENT_METRICS_PREFIX=rawnode_payment

PAYMENT_READINESS=true
PAYMENT_READINESS_CRITICAL=false
PAYMENT_HEALTH_CHECK_ON_BOOT=false
PAYMENT_HEALTH_TIMEOUT_MS=10000
PAYMENT_SHUTDOWN_TIMEOUT_MS=30000
PAYMENT_BINDING_COLLISION=preserve
PAYMENT_REGISTER_COMMANDS=true
PAYMENT_REGISTER_ROUTES=true
PAYMENT_APP_HELPERS=true
PAYMENT_AUTOLOAD_PROVIDERS=true
PAYMENT_ENCRYPTION_KEY_ID=primary
PAYMENT_REJECT_RAW_CARD=true
PAYMENT_MAX_METADATA_KEYS=50
PAYMENT_MAX_METADATA_VALUE_BYTES=500
PAYMENT_MAX_DEPTH=24
PAYMENT_MAX_KEYS=4096
PAYMENT_MAX_INPUT_BYTES=2097152

PAYMENT_TENANCY=false
PAYMENT_TENANT_REQUIRED=false
PAYMENT_DATABASE_BINDING=db
PAYMENT_REDIS_CONNECTION=
PAYMENT_AUDIT_BINDING=audit.sink
PAYMENT_WEBHOOK_TENANT_RESOLVER=payment.webhook.tenantResolver
PAYMENT_PROVIDER_TAG=payment.provider
PAYMENT_DUPLICATE_PROVIDER_POLICY=preserve

# Built-in deterministic provider for tests only.
PAYMENT_FAKE_ENABLED=false
PAYMENT_FAKE_OUTCOME=success
PAYMENT_FAKE_LATENCY_MS=0



#-----------------------------------------------------------------------------
# Recommended production overrides
# -----------------------------------------------------------------------------
# PAYMENT_PROFILE=production
# PAYMENT_ENVIRONMENT=production
# PAYMENT_REQUIRED=true
# PAYMENT_FAIL_FAST=true
# PAYMENT_STRICT_CONFIG=true
# PAYMENT_BINDING_COLLISION=error
# PAYMENT_WEBHOOK_ROUTE_COLLISION=error
# PAYMENT_WEBHOOK_ROUTE_REQUIRED=true
# PAYMENT_REQUIRE_WEBHOOK_SECRETS=true
# PAYMENT_READINESS_CRITICAL=true
# PAYMENT_HEALTH_CHECK_ON_BOOT=true
# STRIPE_ENABLED=true
# STRIPE_API_KEY=<secret-manager-resolved-live-key>
# STRIPE_WEBHOOK_SECRETS=<primary>,<previous>
# PAYMENT_STORE=rawmongo
# PAYMENT_LEDGER_STORE=rawmongo
# PAYMENT_IDEMPOTENCY_STORE=rawmongo
# PAYMENT_WEBHOOK_STORE=rawmongo
# PAYMENT_OUTBOX_STORE=rawmongo
# PAYMENT_ALLOW_MEMORY_STORES=false
# PAYMENT_IDEMPOTENCY_REQUIRED=true
# PAYMENT_QUEUE_DRIVER=redis-stream
# PAYMENT_QUEUE_WORKER=false                  # true only in dedicated payment workers
# PAYMENT_QUEUE_STRICT_RECOVERY=true
# PAYMENT_WEBHOOK_ASYNC=true
# PAYMENT_OUTBOX=true
# PAYMENT_OUTBOX_AUTOSTART=true
# PAYMENT_OUTBOX_EVENTS=true
# PAYMENT_EVENTS_REDIS=true
# PAYMENT_ENCRYPTION_KEY=<independent-32+-byte-random-secret>
# PAYMENT_ENCRYPTION_KEY_ID=2026-07-primary
# PAYMENT_TENANCY=true                        # enable only when tenant resolution is wired
# PAYMENT_TENANT_REQUIRED=true
