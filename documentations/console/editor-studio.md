I have also been thinking: We have a powerful editor (rawnode-editor) with source : rawnode-src-editor-full-code.txt (backend), rawnode-resources-assets-js-editor-full-code.txt (frontend), together with our rawnode-view (rawnode-src-view-full-code.txt) and others (rawnode-src-events-full-code.txt, rawnode-src-ws-full-code.txt, rawnode-src-udp-full-code.txt, rawnode-src-tcp-full-code.txt, rawnode-src-http-full-code.txt, rawnode-src-live-full-code.txt, rawnode-resources-assets-js-rawnode-ws-client-full-code.txt, etc). Is possible to implement production grade and enterprise editor commands: so that we create editors, editor views/scripts/ (specific editors/editor types. textarea, blogs, article, collaborations, etc, with variables, etc), etc. I also think our view module also has markdown as well. Please be as creative as your wish. Is it possible? If yes: it is even worth it/needed?


 Here is .env.d/42-editor-pwa.env: # =============================================================================
# Editor and PWA
# =============================================================================
# Shared, non-secret defaults. Environment-local and secret layers may override
# these values according to the RawNode dotenv source plan.

# -----------------------------------------------------------------------------
# PWA
# -----------------------------------------------------------------------------

PWA_ENABLED=true
PWA_APP_NAME=${APP_NAME}
PWA_SHORT_NAME="Mama Africa"
PWA_START_URL=/app-ecommerce-dashboard
PWA_THEME_COLOR="#111111"
PWA_BACKGROUND_COLOR="#111111"


# =============================================================================
# RawNode Editor — production provider, readiness, and durability contract
# =============================================================================

#The active profile now establishes one coherent production contract:

EDITOR_PROFILE=production
EDITOR_FAIL_FAST=true
EDITOR_STRICT_CONFIG=true
EDITOR_EAGER_ENGINE=true
EDITOR_EXPOSE_GLOBAL=false

EDITOR_ROLLBACK_ON_FAILURE=true
EDITOR_CONFIG_DRIFT_POLICY=error

EDITOR_BOOT_TIMEOUT_MS=60s
EDITOR_HEALTH_TIMEOUT_MS=15s
EDITOR_DEPENDENCY_TIMEOUT_MS=5s
EDITOR_SHUTDOWN_TIMEOUT_MS=20s

# All enterprise integrations are required:

EDITOR_REQUIRE_MONGO=true
EDITOR_REQUIRE_EVENTS=true
EDITOR_REQUIRE_ROUTER=true
EDITOR_REQUIRE_REALTIME_SERVER=true
EDITOR_REQUIRE_CACHE=true
EDITOR_REQUIRE_AUTHORIZATION_INTEGRATION=true
EDITOR_REQUIRE_OUTBOX_WORKER=true
EDITOR_REQUIRE_COMPILED_SCHEMA=true

#Persistence is strict:


EDITOR_ATOMIC=true
EDITOR_TRANSACTION_FALLBACK=false
EDITOR_REVISIONS=true
EDITOR_INTEGRITY_CHAIN=true
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true

# Security defaults fail closed:


EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_REQUIRE_MEMBERSHIP=true
EDITOR_ALLOW_RAW_HTML=false
EDITOR_DATA_IMAGES=false
EDITOR_ALLOW_GLOBAL_BROADCAST_FALLBACK=false

