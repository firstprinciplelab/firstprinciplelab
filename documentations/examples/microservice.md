Improve this prompt for the best outcome of our microservice module examples and full usages : Provide full usage examples of our microservice module (rawnode-microservice) with source rawnode-src-microservice-full-code.txt and others: rawnode-src-events-full-code.txt (backen) and rawnode-resources-assets-js-events-full-code.txt (frontend) rawnode-src-editor-full-code.txt (backend) and resources-assets-js-editor-full-code.txt(frontend), rawnode-src-sdspa-full-code.txt (backend) and rawnode-resources-assets-js-sdspa-full-code.txt(frontend), rawnode-src-live-full-code.txt(backend) and rawnode-resources-assets-js-live-full-code.txt(frontend),  resources-assets-js-reactive-full-code.txt, rawnode-src-cache-full-code.txt, rawnode-src-routes-full-code.txt,rawnode-src-redis-full-code.txt, rawnode-src-code-highlighter-full-code.txt(backend) and  rawnode-resources-assets-js-highlighter-full-code.txt (frontend), rawnode-src-view-full-code.txt (backen) and rawnode-resources-assets-js-view-full-code.txt (frontend) .txt, etc from very basic to advanced production grade  and enterprise  level.


 Here is .env.dev/65-microservice.env.example:
# RawNode Microservice Fabric v1.1 semantic-hardening profile
MICROSERVICE_ENABLED=true
MICROSERVICE_PROFILE=enterprise
MICROSERVICE_APPLICATION=rawnode
MICROSERVICE_NAMESPACE=default
MICROSERVICE_AUTO_START=true

# Discovery and renewable registration lease
MICROSERVICE_DISCOVERY_DRIVER=memory
MICROSERVICE_DISCOVERY_REQUIRED=false
MICROSERVICE_DISCOVERY_FAIL_CLOSED=false
MICROSERVICE_DISCOVERY_INCLUDE_DEGRADED=false
MICROSERVICE_DISCOVERY_CACHE_MS=1000
MICROSERVICE_DISCOVERY_STALE_MS=5000
MICROSERVICE_LEASE_TTL_MS=30000
MICROSERVICE_LEASE_RENEW_MS=10000
MICROSERVICE_LEASE_MAX_FAILURES=2

# Client admission and resilience
MICROSERVICE_BALANCER=ewma
MICROSERVICE_HEALTH_EJECTION_MS=15000
MICROSERVICE_TIMEOUT_MS=15000
MICROSERVICE_RETRY_ATTEMPTS=3
MICROSERVICE_CIRCUIT_ENABLED=true
MICROSERVICE_MAX_CONCURRENT=256
MICROSERVICE_MAX_QUEUED=1024

# Renewable idempotency ownership. RENEW_MS must be smaller than PENDING_MS.
MICROSERVICE_IDEMPOTENCY_DRIVER=memory
MICROSERVICE_IDEMPOTENCY_PENDING_MS=60000
MICROSERVICE_IDEMPOTENCY_RENEW=true
MICROSERVICE_IDEMPOTENCY_RENEW_MS=20000
MICROSERVICE_IDEMPOTENCY_POLL_MS=25
MICROSERVICE_REQUIRE_IDEMPOTENCY=false

# Durable inbox ownership. RENEW_MS must be smaller than PROCESSING_MS.
MICROSERVICE_INBOX_DRIVER=memory
MICROSERVICE_INBOX_PROCESSING_MS=60000
MICROSERVICE_INBOX_RENEW=true
MICROSERVICE_INBOX_RENEW_MS=20000
MICROSERVICE_INBOX_POLL_MS=25

# Fenced workflow ownership and orphan recovery
MICROSERVICE_WORKFLOW_DRIVER=memory
MICROSERVICE_WORKFLOW_LEASE_TTL_MS=30000
MICROSERVICE_WORKFLOW_RENEW_MS=10000
MICROSERVICE_WORKFLOW_RECOVERY=false
MICROSERVICE_WORKFLOW_RECOVERY_SCAN_MS=5000
MICROSERVICE_WORKFLOW_RECOVERY_BATCH=50
MICROSERVICE_WORKFLOW_CLOSE_MS=10000

MICROSERVICE_DEAD_LETTER_DRIVER=memory

# Durable Events require a resolvable outbox capability during prepare().
MICROSERVICE_EVENTS_DURABLE=false
# MICROSERVICE_EVENT_OUTBOX_BINDING=rawmongo.outbox

# Enterprise permits unsigned trusted in-process dispatch but rejects unsigned
# remote envelopes. Configure a purpose-specific key before remote service use.
MICROSERVICE_SECURITY_ENABLED=false
MICROSERVICE_REQUIRE_SIGNATURES=false
# Production: use an independent key of at least 32 random bytes.
# MICROSERVICE_MINIMUM_KEY_BYTES=32
# MICROSERVICE_KEY_ID=microservice-2026-08
# MICROSERVICE_KEY=

MICROSERVICE_METRICS_ENABLED=true
MICROSERVICE_STUDIO_ENABLED=true


