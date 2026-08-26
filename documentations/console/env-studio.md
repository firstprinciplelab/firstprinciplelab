I have also been thinking: We have a powerful dotenv (rawnode-dotenv) with source : rawnode-src-dotenv-full-code.txt and others: rawnode-src-redis-full-code.txt, rawnode-src-config-full-code.txt, rawnode-src-cache-full-code.txt, rawnode-src-hash-full-code.txt, rawnode-src-rawmongo-full-code.txt, rawnode-src-events-full-code.txt,rawnode-src-fs-full-code.txt, etc. Is possible to implement production grade and enterprise dotenv (env/.env) commands : so that we create env/.env, local env/.env, global env/.env, entire system env,  (redis if needed), observer, events, validations, application env (or .env), developement env (or .env), production env (or .env), runtime env./env specific module env (or .env) etc  (specific module env (or .env) etc . with variables, etc), etc. Please be as creative as your wish. Is it possible? If yes: it is even worth it/needed?


There current is a en entire .env.d/*
and there are: 
.env: # =============================================================================
# RawNode dotenv bootstrap
# =============================================================================
# This file only selects the runtime environment. Shared module defaults live
# in .env.d, environment overrides live in .env.environments, and secrets live
# in .env.secrets.local. Do not add application-module settings here.

APP_ENV=development
NODE_ENV=development


# =============================================================================
# RawNode Chat — safe example configuration
# =============================================================================

CHAT_ENABLED=true
CHAT_REQUIRED=false
CHAT_HTTP_PATH=/chat
CHAT_WS_NAMESPACE=/chat

CHAT_ALLOW_GUESTS=true
CHAT_ALLOW_GUEST_ROOM_CREATION=true
CHAT_DISPLAY_NAME_MIN=2
CHAT_DISPLAY_NAME_MAX=40

CHAT_DEFAULT_ROOM=general
CHAT_MAX_ACTIVE_ROOMS=1000
CHAT_MAX_USERS_PER_ROOM=10000
CHAT_MAX_ACTIVE_SOCKETS=100000

CHAT_MESSAGE_MAX_BYTES=5000
CHAT_HISTORY_LIMIT=50
CHAT_HISTORY_MAXIMUM=100
CHAT_TYPING_TIMEOUT_MS=4000

CHAT_MESSAGE_RATE_LIMIT=30
CHAT_MESSAGE_RATE_WINDOW_MS=10000
CHAT_ROOM_CREATE_RATE_LIMIT=5
CHAT_ROOM_CREATE_RATE_WINDOW_MS=60000
CHAT_TYPING_RATE_LIMIT=12
CHAT_TYPING_RATE_WINDOW_MS=5000

CHAT_DIAGNOSTICS=true

.env.local: # Machine-local non-secret overrides. Never use this file for credentials.

.env.production.example: # RawNode Production Environment Template
# Never commit real production values. Store them in your deployment secret manager.

APP_NAME=RawNode
RAWNODE_APP_NAME=${APP_NAME}
APP_ENV=production
NODE_ENV=production
APP_DEBUG=false
APP_URL=https://example.com
RAWNODE_APP_URL=${APP_URL}
TRUST_PROXY=true

APP_KEY=__generate_unique_production_app_key__
RAWNODE_APP_KEY=${APP_KEY}
SESSION_SECRET=__generate_unique_session_secret__
AUTH_TOKEN_SECRET=__generate_unique_auth_token_hmac_secret__
AUTH_PASSWORD_PEPPER=__generate_stable_password_pepper__
HASH_PEPPER=${AUTH_PASSWORD_PEPPER}
JWT_SECRET=__generate_unique_jwt_secret_or_use_private_key_pair__

DB_CONNECTION=mongodb
DB_HOST=127.0.0.1
DB_PORT=27017
DB_NAME=rawnode_prod
DB_USER=rawnode_app
DB_PASSWORD=__database_password_from_secret_manager__
DB_TLS=true
DB_POOL_MIN=2
DB_POOL_MAX=50

SESSION_COOKIE=__Host-rawnode_sid
SESSION_TTL=7d
SESSION_SECURE=true
SESSION_SAME_SITE=Lax
SESSION_HTTP_ONLY=true
SESSION_STORE=mongo
SESSION_COLLECTION=sessions

AUTH_GUARD=web
AUTH_PROVIDER=users
AUTH_USER_PROVIDER=mongo
AUTH_USERS_COLLECTION=users
AUTH_TOKENS_COLLECTION=auth_tokens
AUTH_REMEMBER_COLLECTION=auth_remember_tokens
AUTH_PASSWORD_RESETS_COLLECTION=auth_password_resets
AUTH_EMAIL_VERIFICATIONS_COLLECTION=auth_email_verifications
AUTH_MONGO_OBJECT_ID=true
AUTH_SOFT_DELETES=true

AUTH_COOKIE_PREFIX=__Host-
AUTH_COOKIE_SECURE=true
AUTH_COOKIE_SAME_SITE=Lax
AUTH_REMEMBER=true
AUTH_REMEMBER_COOKIE=__Host-rawnode_remember
AUTH_REMEMBER_TTL=30d
AUTH_REMEMBER_ROTATE_ON_USE=true
AUTH_REMEMBER_FINGERPRINT=true
AUTH_REMEMBER_REVOKE_ON_PASSWORD_CHANGE=true
AUTH_DESTROY_SESSION_ON_LOGOUT=false

AUTH_TOKEN_HASH=hmac-sha256
AUTH_TOKEN_ENCODING=hex
AUTH_SCRYPT_N=32768
AUTH_SCRYPT_R=8
AUTH_SCRYPT_P=1
AUTH_SCRYPT_KEYLEN=64
AUTH_SCRYPT_SALT_LEN=16
AUTH_SCRYPT_MAXMEM=67108864

AUTH_PASSWORD_MIN_LENGTH=12
AUTH_PASSWORD_MAX_LENGTH=512
AUTH_PASSWORD_REQUIRE_MIXED_CASE=true
AUTH_PASSWORD_REQUIRE_NUMBERS=true
AUTH_PASSWORD_REQUIRE_SYMBOLS=false
AUTH_PASSWORD_REJECT_COMMON=true
AUTH_PASSWORD_REHASH_ON_LOGIN=true
AUTH_PASSWORD_HISTORY=5

AUTH_API_HEADER=authorization
AUTH_BEARER_PREFIX=Bearer 
AUTH_API_TOKEN_TYPE=api
AUTH_TOKEN_PREFIX=rn_pat_
AUTH_TOKEN_TTL=30d
AUTH_TOKEN_BYTES=32
AUTH_TOKEN_DEFAULT_ABILITIES=*
AUTH_TOKEN_FINGERPRINT=true
AUTH_TOKEN_TOUCH=true
AUTH_TOKEN_PRUNE_EXPIRED=true
AUTH_TOKEN_REVOKE_ON_PASSWORD_CHANGE=true
AUTH_API_QUERY_KEY=

JWT_ALGORITHMS=HS256
JWT_ISSUER=https://example.com
JWT_AUDIENCE=rawnode-api
JWT_CLOCK_TOLERANCE=10
JWT_NON_BLOCKING=true
AUTH_JWT_LOOKUP_USER=false
AUTH_JWT_HEADER=authorization
AUTH_JWT_COOKIE=
AUTH_JWT_ACCEPT_RAW=false
AUTH_JWT_ID_CLAIM=sub
AUTH_JWT_FALLBACK_TO_PAYLOAD=true
AUTH_JWT_QUERY_KEY=
AUTH_ALLOW_QUERY_TOKENS_IN_PRODUCTION=false
JWT_REVOCATION_PREFIX=auth:jwt:revoked:

AUTH_LIMITER_ENABLED=true
AUTH_LIMITER_DRIVER=cache
AUTH_LOGIN_MAX_ATTEMPTS=5
AUTH_LOGIN_DECAY=60s
AUTH_LOGIN_LOCKOUT_DECAY=15m
AUTH_LIMITER_PREFIX=auth:login:
AUTH_LIMITER_KEY_BY=ip,login

AUTH_MFA_ENABLED=true
AUTH_MFA_REQUIRED=false
AUTH_MFA_REQUIRED_FOR_ADMINS=true
AUTH_MFA_ISSUER=${APP_NAME}
AUTH_MFA_RECOVERY_CODES=8
AUTH_MFA_TRUSTED_DEVICES=true
AUTH_MFA_TRUSTED_DEVICE_TTL=30d
AUTH_MFA_TRUST_COOKIE=__Host-rawnode_mfa_trust
AUTH_MFA_TOTP_STEP=30
AUTH_MFA_TOTP_DIGITS=6
AUTH_MFA_TOTP_WINDOW=1
AUTH_MFA_TOTP_ALGORITHM=SHA1

AUTH_PASSWORD_RESET_TTL=30m
AUTH_PASSWORD_RESET_THROTTLE=60s
AUTH_PASSWORD_RESET_TOKEN_BYTES=32
AUTH_PASSWORD_CONFIRMATION=true
AUTH_PASSWORD_CONFIRM_TIMEOUT=15m
AUTH_EMAIL_VERIFICATION=true
AUTH_EMAIL_VERIFICATION_TTL=24h
AUTH_EMAIL_VERIFICATION_SIGNED_ROUTE=true

AUTH_METRICS=true
AUTH_METRICS_PREFIX=rawnode_auth
AUTH_AUDIT=true
AUTH_AUDIT_REQUEST_ID=true
AUTH_AUDIT_IP_HASH=true
AUTH_AUDIT_UA_HASH=true
AUTH_DIAGNOSTICS=true
AUTH_DIAGNOSTICS_THROW=true
AUTH_WARN_WEAK_SECRETS=true
AUTH_FAIL_FAST=true
AUTH_STRICT_PRODUCTION=true
AUTH_REQUIRE_APP_KEY=true
AUTH_REQUIRE_DISTINCT_SECRETS=true
AUTH_ALLOW_MEMORY_PROVIDER_IN_PRODUCTION=false
AUTH_FORCE_HTTPS=true
AUTH_ALLOWED_REDIRECT_HOSTS=example.com,www.example.com
AUTH_INDEXES_AUTO_CREATE=false

AUTH_TENANCY=false
AUTH_TENANT_HEADER=x-tenant-id
AUTH_DEFAULT_TENANT=default
AUTH_TENANT_FIELD=

MAIL_ENABLED=true
MAIL_PROVIDER=mailgun
MAIL_FROM_ADDRESS=no-reply@example.com
MAIL_FROM_NAME=${APP_NAME}
AUTH_MAIL_FROM=${MAIL_FROM_ADDRESS}
AUTH_MAIL_FROM_NAME=${MAIL_FROM_NAME}
MAILGUN_DOMAIN=mg.example.com
MAILGUN_API_KEY=__mailgun_api_key_from_secret_manager__
MAILGUN_SIGNING_KEY=__mailgun_signing_key_from_secret_manager__

.env.secrets.example: # =============================================================================
# RawNode secret variable names — safe template
# =============================================================================
# Copy to .env.secrets.local, chmod 0600, and inject real values securely.

APP_KEY=replace_with_secure_app_key
RAWNODE_APP_KEY=${APP_KEY}
DB_PASSWORD=
HASH_PEPPER=replace_with_secure_hash_pepper
AUTH_PASSWORD_PEPPER=${HASH_PEPPER}
JWT_SECRET=replace_with_secure_jwt_secret
SESSION_SECRET=replace_with_secure_session_secret
MAILGUN_API_KEY=replace_with_secure_mailgun_api_key
MAILGUN_SIGNING_KEY=replace_with_secure_mailgun_signing_key
MAIL_REALTIME_SECRET=replace_with_secure_mail_realtime_secret
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_SA_PRIVATE_KEY_PEM=
GMAIL_APP_PASS=
LIVE_SECRET=replace_with_secure_live_secret
UDP_HANDSHAKE_SECRET=replace_with_secure_udp_handshake_secret
LOG_AUDIT_SECRET=
STRIPE_SANDBOX_API_KEY=
STRIPE_API_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_WEBHOOK_SECRETS=
PAYMENT_ENCRYPTION_KEY=
WS_REDIS_URL=
WS_REDIS_PASSWORD=
WS_CLUSTER_SECRET=
KANBAN_REALTIME_SECRET=replace_with_secure_kanban_realtime_secret
CACHE_REDIS_PASSWORD=
SESSION_KEY_PRIMARY=${APP_KEY}
EVENTS_REDIS_SECRET=${APP_KEY}
 
.env.secrets.local: # =============================================================================
# RawNode local secrets — NEVER COMMIT
# =============================================================================
# Permissions: 0600. Values in this generated migration preserve the current
# monolithic snapshot exactly; rotate every real credential after migration.

APP_KEY=Y_TnRkN2oX1Y-RwZX2LnBs9l6XI39oc4CDT-6tNlV8Rv7Oe1UV4cOXSyse9E6E-H
RAWNODE_APP_KEY=${APP_KEY}
DB_PASSWORD=
HASH_PEPPER=super_secret_pepper_string_for_hashing
AUTH_PASSWORD_PEPPER=${HASH_PEPPER}
JWT_SECRET=base64:e9PcbpZ4p5u+RFMRJsJMHYBK5whm77nBjllcC+RJTQU=
SESSION_SECRET=rawnode-dev-secret-change-before-production
MAILGUN_API_KEY=cd70cecd9aaafced4e3380f61d1ed767-3af52e3b-d01f67ed
MAILGUN_SIGNING_KEY=2c7b93bf0f78fb65e1b85f84a0d183ec
MAIL_REALTIME_SECRET=replace_with_a_distinct_long_random_secret
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_SA_PRIVATE_KEY_PEM=
GMAIL_APP_PASS=
LIVE_SECRET=replace_with_a_long_random_secret
UDP_HANDSHAKE_SECRET=IYdaR9kim0QohGbP61d6qYrdo-LfnEU3fmIzvlCrMuA
LOG_AUDIT_SECRET=
STRIPE_SANDBOX_API_KEY=
STRIPE_API_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_WEBHOOK_SECRETS=
PAYMENT_ENCRYPTION_KEY=
WS_REDIS_URL=
WS_REDIS_PASSWORD=
WS_CLUSTER_SECRET=
KANBAN_REALTIME_SECRET=replace_with_a_separate_long_random_secret
CACHE_REDIS_PASSWORD=
SESSION_KEY_PRIMARY=${APP_KEY}
EVENTS_REDIS_SECRET=${APP_KEY}
 
.env.development.local: # Development-only machine overrides. This file may remain empty.
 
.env.cleaned (but I am not sure it is even used): # =============================================================================
# Mama Africa VIP - Local Development Environment
# =============================================================================

# -----------------------------------------------------------------------------
# Application
# -----------------------------------------------------------------------------

APP_NAME="Mama Africa VIP"
RAWNODE_APP_NAME=${APP_NAME}
APP_ENV=development
NODE_ENV=development
APP_DEBUG=true

APP_URL=http://localhost:3000
RAWNODE_APP_URL=${APP_URL}
PUBLIC_SITE_URL=https://mamaafricavip.com
POS_APP_URL=${APP_URL}
API_URL=${APP_URL}

# # Replace before production.
# APP_KEY=change_me_to_a_long_random_secure_string
# RAWNODE_APP_KEY=${APP_KEY}

# Generate locally with node:crypto. Never commit the real production value.
APP_KEY=Y_TnRkN2oX1Y-RwZX2LnBs9l6XI39oc4CDT-6tNlV8Rv7Oe1UV4cOXSyse9E6E-H
RAWNODE_APP_KEY=${APP_KEY}

GREETING="Hello ${APP_NAME}"


# =============================================================================
# RawMongo / MongoDB — Mama Africa VIP local enterprise profile
# MONGO_FAIL_FAST stays true because Editor marks Mongo as a required durable dependency.
# Keep this block only once in .env; later duplicate keys override earlier ones.
# =============================================================================

DB_CONNECTION=mongodb
DB_HOST=127.0.0.1
DB_PORT=27017
DB_NAME=mama_africa_vip
DB_USER=
DB_PASSWORD=

# Prefer a secret-injected URI in production. Do not commit credentials.
# MONGO_URI=mongodb://user:password@mongo-1:27017,mongo-2:27017/mama_africa_vip?replicaSet=rs0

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

# Production deployment overrides:
# MONGO_PROFILE=production
# MONGO_FAIL_FAST=true
# MONGO_MIN_POOL_SIZE=0
# MONGO_MAX_POOL_SIZE=100
# MONGO_MAX_IDLE_TIME_MS=60000
# MONGO_RETRY_READS=true
# MONGO_RETRY_WRITES=true
# MONGO_RETRY_ATTEMPTS=1
# MONGO_FREEZE_EXTENSIONS=true


# -----------------------------------------------------------------------------
# Security / Hash / JWT
# -----------------------------------------------------------------------------

HASH_PEPPER=super_secret_pepper_string_for_hashing
# HASH_PEPPER=<generate-and-store-securely>
AUTH_PASSWORD_PEPPER=${HASH_PEPPER}
AUTH_PASSWORD_FIELD=password_hash
AUTH_PASSWORD_MIN_LENGTH=8

# JWT_SECRET=change_me_to_a_long_random_jwt_secret
# JWT_ISSUER=http://localhost:3000
# JWT_AUDIENCE=mama-africa-vip
# AUTH_JWT_LOOKUP_USER=false


JWT_ENABLED=true
JWT_PROFILE=strict
JWT_BINDING_MODE=facade

# Generate:
# node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
JWT_SECRET=base64:e9PcbpZ4p5u+RFMRJsJMHYBK5whm77nBjllcC+RJTQU=

JWT_ALGORITHM=HS256
JWT_SIGN_ALGORITHMS=HS256
JWT_VERIFY_ALGORITHMS=HS256

JWT_ISSUER=http://localhost:3000
JWT_AUDIENCE=mama-africa-vip
JWT_EXPIRES_IN=15m
JWT_MAX_AGE=20m
JWT_CLOCK_TOLERANCE=5
JWT_VERIFY_DEADLINE_MS=5000
JWT_NON_BLOCKING=true
JWT_MIN_HMAC_BYTES=32

JWT_WARMUP=false
JWT_FAIL_FAST=false
JWT_FAIL_ON_DOCTOR_CRITICAL=false
JWT_DOCTOR_ON_BOOT=true
JWT_HEALTH_CHECK_ON_BOOT=true
JWT_BOOT_SUMMARY=true

JWT_METRICS=true
JWT_AUDIT=true
JWT_DIAGNOSTICS=true
JWT_AUDIT_EVENTS=true
JWT_AUDIT_LOG=false

JWT_EXPOSE_ERRORS=false
JWT_EXPOSE_GLOBAL=false
JWT_REVOCATION_ENABLED=false

AUTH_JWT_LOOKUP_USER=false


# -----------------------------------------------------------------------------
# Sessions
# -----------------------------------------------------------------------------

SESSION_SECRET=rawnode-dev-secret-change-before-production
SESSION_DOMAIN=
SESSION_SECURE=false
SESSION_SAME_SITE=lax


# -----------------------------------------------------------------------------
# Authentication
# -----------------------------------------------------------------------------

AUTH_GUARD=web
AUTH_PROVIDER=users
AUTH_USER_PROVIDER=mongo

AUTH_USERS_COLLECTION=users
AUTH_TOKENS_COLLECTION=auth_tokens
AUTH_REMEMBER_COLLECTION=auth_remember_tokens

AUTH_TOKEN_PREFIX=rn_pat_
AUTH_TOKEN_TTL=30d

AUTH_REMEMBER_COOKIE=rawnode_remember
AUTH_REMEMBER_TTL=30d

AUTH_LOGIN_MAX_ATTEMPTS=5
AUTH_LOGIN_DECAY=60s

AUTH_METRICS=true
AUTH_AUDIT=true
AUTH_REQUIRE_EMAIL_VERIFIED=true
AUTH_HOME_ROUTE=/


# -----------------------------------------------------------------------------
# Mail / Mailgun
# -----------------------------------------------------------------------------
# Rotate these if they were pasted/shared anywhere.
# Prefer using mg.mamaafricavip.com after your Mailgun domain is verified.

MAIL_ENABLED=true
MAIL_PROVIDER=mailgun
MAIL_DEFAULT_PROVIDER=${MAIL_PROVIDER}
MAIL_SANDBOX=false
MAIL_FAIL_FAST=false

MAILGUN_DOMAIN=rawnodejs.com
MAILGUN_API_KEY=cd70cecd9aaafced4e3380f61d1ed767-3af52e3b-d01f67ed
MAILGUN_SIGNING_KEY=2c7b93bf0f78fb65e1b85f84a0d183ec
MAILGUN_REGION=us
MAILGUN_RECIPIENT_LIMIT=1

MAIL_FROM_ADDRESS=no-reply@mamaafricavip.com
MAIL_FROM_NAME="Mama Africa VIP"

AUTH_MAIL_FROM=${MAIL_FROM_ADDRESS}
AUTH_MAIL_FROM_NAME=${MAIL_FROM_NAME}

EMAIL_VERIFICATION_TTL_HOURS=24


# -----------------------------------------------------------------------------
# Password Reset
# -----------------------------------------------------------------------------

PASSWORD_RESET_TTL_MINUTES=60
PASSWORD_RESET_FAIL_LOUD=true
AUTH_EXPOSE_DEV_RESET_URL=true
AUTH_RESET_SUCCESS_REDIRECT=/auth-login-cover?reset=1


# -----------------------------------------------------------------------------
# RawNode Validator — development-safe compatibility settings
# -----------------------------------------------------------------------------
VALIDATOR_ENABLED=true
VALIDATOR_PROFILE=legacy
VALIDATOR_FAIL_FAST=false
VALIDATOR_FREEZE_REGISTRY=false
VALIDATOR_HEALTH_ON_BOOT=true
VALIDATOR_COMPATIBILITY_ON_BOOT=false
VALIDATOR_DATABASE=true
VALIDATOR_DATABASE_REQUIRED=false
VALIDATOR_EAGER_MANAGER=true
VALIDATOR_EAGER_EMAIL=false
VALIDATOR_METRICS=true
VALIDATOR_EVENTS=true
VALIDATOR_SLOW_MS=25
VALIDATOR_WORKERS=false
VALIDATOR_EMAIL_MODE=domain
VALIDATOR_EMAIL_SMTP=false
VALIDATOR_EMAIL_RCPT_PROBE=false
VALIDATOR_EMAIL_TLS_PROBE=false
VALIDATOR_EMAIL_TLS_VERIFY=true

# -----------------------------------------------------------------------------
# Production override — enable after the compatibility suite passes
# Place these in .env.production or the production secret/config environment.
# -----------------------------------------------------------------------------
# VALIDATOR_PROFILE=enterprise
# VALIDATOR_FAIL_FAST=true
# VALIDATOR_FREEZE_REGISTRY=true
# VALIDATOR_COMPATIBILITY_ON_BOOT=true
# VALIDATOR_UNKNOWN_KEYS=error
# VALIDATOR_BLOCKED_KEY_POLICY=error
# VALIDATOR_GETTER_POLICY=reject
# VALIDATOR_CYCLE_POLICY=error
# VALIDATOR_UNICODE_POLICY=warn
# VALIDATOR_DEADLINE_MS=10000
# VALIDATOR_MAX_ERRORS=250
# VALIDATOR_DATABASE_REQUIRED=true
# VALIDATOR_DIAGNOSTICS_ROUTES=false


# -----------------------------------------------------------------------------
# Optional Gmail / Google integrations
# -----------------------------------------------------------------------------
# Keep disabled in local dev unless actively testing Gmail OAuth/service account.
# Never commit real credentials.

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_CLIENT_REDIRECT_URL=http://localhost:3000/oauth2callback

GOOGLE_SA_EMAIL=
GOOGLE_SA_PRIVATE_KEY_PEM=
GOOGLE_SA_CLIENT_ID=

GMAIL_USER=
GMAIL_APP_PASS=
GMAIL_APP_NAME="Mama Africa VIP"
GMAIL_USER_SENDER=


# -----------------------------------------------------------------------------
# HTTP
# -----------------------------------------------------------------------------

HTTP_ENABLED=true
HTTP_BOOT_SUMMARY=true
HTTP_FAIL_FAST=false

HTTP_REQUEST_ID_HEADER=x-request-id
HTTP_EXPOSE_REQUEST_ID=true

HTTP_JSON_MAX_BYTES=1mb
HTTP_JSON_ASYNC_THRESHOLD=64kb
HTTP_JSON_STRICT=false
HTTP_JSON_CACHE_SMALL=false
HTTP_JSON_WORKERS=
HTTP_JSON_WORKER_MAX_PENDING=

HTTP_REQUEST_TIMEOUT=0
HTTP_ROUTE_TIMEOUT=30s

HTTP_SECURITY_NONCE=true
HTTP_HSTS=false
HTTP_HSTS_MAX_AGE=31536000
HTTP_REFERRER_POLICY=strict-origin-when-cross-origin

CORS_ORIGINS=
CORS_CREDENTIALS=false
HTTP_CORS_API_ORIGINS=${CORS_ORIGINS}
HTTP_CORS_API_CREDENTIALS=${CORS_CREDENTIALS}

TRUST_PROXY=false

# Local development: do not globally throttle every browser asset/view/AJAX request.
HTTP_RATE_LIMIT_ENABLED=false
HTTP_RATE_LIMIT=0
HTTP_RATE_LIMIT_WINDOW=1m
HTTP_RATE_LIMIT_INCLUDE_ROUTE=true

# Keep presets available for explicit route-level throttles.
HTTP_RATE_LIMIT_API=120
HTTP_RATE_LIMIT_API_WINDOW=1m
HTTP_RATE_LIMIT_WEB=300
HTTP_RATE_LIMIT_WEB_WINDOW=1m
HTTP_RATE_LIMIT_AUTH=20
HTTP_RATE_LIMIT_AUTH_WINDOW=1m

HTTP_INTERNAL_ROUTES=false
HTTP_HEALTH_PATH=/health
HTTP_READY_PATH=/ready
HTTP_METRICS_PATH=/metrics
HTTP_METRICS_ROUTE=false
HTTP_METRICS=true

HTTP_SESSION_DEFAULT=true
HTTP_AUTH_REMEMBER_INTENDED=false


# -----------------------------------------------------------------------------
# Access / RBAC
# -----------------------------------------------------------------------------

ACCESS_ENABLED=true
ACCESS_GUARD=web

# Keep true in development so roles/permissions/indexes are bootstrapped.
# In production, you can set these false after migrations/sync have run.
ACCESS_SYNC_DEFAULTS=true
ACCESS_ENSURE_INDEXES=true

ACCESS_BOOT_SUMMARY=true
ACCESS_DIAGNOSTICS_LOG=true
ACCESS_FAIL_FAST=false
ACCESS_EXPOSE_GLOBAL=true

ACCESS_DEFAULT_EFFECT=deny

ACCESS_SUPER_ADMIN=true
ACCESS_SUPER_ADMIN_ROLE=super-admin
ACCESS_SUPER_ADMIN_PERMISSION=system.**
ACCESS_SUPER_ADMIN_AUDIT=true

ACCESS_ADMIN_ROLES=super-admin,admin
ACCESS_ADMIN_PERMISSIONS=admin.access
ACCESS_ADMIN_MODE=any
ACCESS_ADMIN_JSON=false

ACCESS_REDIRECT_TO=/auth-login-cover
ACCESS_FORBIDDEN_REDIRECT_TO=/forbidden
ACCESS_MIDDLEWARE_JSON=false

ACCESS_CACHE=true
ACCESS_CACHE_STORE=auth
ACCESS_CACHE_TTL=5m
ACCESS_CACHE_WARM_ON_BOOT=false

ACCESS_AUDIT=true
ACCESS_AUDIT_STORE=events
ACCESS_METRICS=true

# Temporary rollout flag for your app-level helper/fallback logic only.
# Core Access role middleware still requires model_roles assignments.
ACCESS_USER_ROLE_FALLBACK=true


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

PRODUCT_SEED_COUNT=75
PRODUCT_SEED_CHUNK=25
PRODUCT_SEED_SKU_PREFIX=MAV
PRODUCT_SEED_IMAGE_PREFIX=/assets/img/ecommerce-images
PRODUCT_SEED_UPDATE=false
PRODUCT_SEED_DRY_RUN=false


PRODUCT_UPLOAD_DISK=public
PRODUCT_UPLOAD_PREFIX=products
PRODUCT_UPLOAD_URL_PREFIX=/assets/images

FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FS_LINK_CREATE_SOURCE=true


# -----------------------------------------------------------------------------
# Cache
# -----------------------------------------------------------------------------

CACHE_STORE=app
CACHE_PREFIX=mama_africa_vip:development:cache
CACHE_KEY_PREFIX=rncache

CACHE_TTL_ENGINE=wheel
CACHE_TTL_BUDGET_MS=4
CACHE_TTL_MAX_PER_TICK=1000
CACHE_TTL_COMPACT_FACTOR=3
CACHE_TTL_JITTER=5%

CACHE_REDIS_ENABLED=false
CACHE_REDIS_HOST=127.0.0.1
CACHE_REDIS_PORT=6379
CACHE_REDIS_DB=0
CACHE_REDIS_PASSWORD=

CACHE_INVALIDATION=false
CACHE_INVALIDATION_CHANNEL=rawnode:cache:invalidate
CACHE_INVALIDATION_FAIL_FAST=false
CACHE_INVALIDATION_START_TIMEOUT_MS=1500

CACHE_L2_WRITE_MODE=async
CACHE_L2_MAX_PENDING_WRITES=10000
CACHE_L2_OVERFLOW=drop-oldest
CACHE_L2_CIRCUIT_BREAKER=true
CACHE_L2_CIRCUIT_OPEN_MS=2000

CACHE_EMIT_EVENTS=true
CACHE_LOG_ERRORS=true
CACHE_LOG_REDIS=false
CACHE_BOOT_SUMMARY=true

CACHE_HEALTH_ENABLED=true
CACHE_HEALTH_HEARTBEAT_MS=0
CACHE_COMMANDS_ENABLED=true
CACHE_VIEW_HELPERS=true
CACHE_VIEW_FRAGMENTS=true
CACHE_ROUTE_HELPERS=true
CACHE_MODEL_WIRING=true
CACHE_MODEL_STORE=app

CACHE_EAGER_DEFAULT=false
CACHE_EAGER_STORES=
CACHE_WARM_ON_BOOT=false
CACHE_FAIL_FAST=false
CACHE_CLOSE_TIMEOUT_MS=5000


# -----------------------------------------------------------------------------
# PWA
# -----------------------------------------------------------------------------

PWA_ENABLED=true
PWA_APP_NAME=${APP_NAME}
PWA_SHORT_NAME="Mama Africa"
PWA_START_URL=/app-ecommerce-dashboard
PWA_THEME_COLOR="#111111"
PWA_BACKGROUND_COLOR="#111111"


# -----------------------------------------------------------------------------
# View Auth / Access Directives
# -----------------------------------------------------------------------------

VIEW_AUTH_ACCESS=true
VIEW_AUTH_HELPERS=true
VIEW_AUTH_DIRECTIVES=true
VIEW_AUTH_COMPOSER=true

VIEW_SUPER_ADMIN_ROLE=${ACCESS_SUPER_ADMIN_ROLE}
VIEW_SUPER_ADMIN_PERMISSION=${ACCESS_SUPER_ADMIN_PERMISSION}
VIEW_ADMIN_ROLES=${ACCESS_ADMIN_ROLES}
VIEW_ADMIN_PERMISSIONS=${ACCESS_ADMIN_PERMISSIONS}
VIEW_STAFF_ROLES=staff,employee,manager,admin,super-admin
VIEW_ACCESS_ROLE_FALLBACK=${ACCESS_USER_ROLE_FALLBACK}


# -----------------------------------------------------------------------------
# View: use the configured compiled-template cache and memoize presentation ACLs
# -----------------------------------------------------------------------------
VIEW_CACHE_MAX_ITEMS=10000
VIEW_ACCESS_MEMOIZE=true
VIEW_ACCESS_AUDIT=false
VIEW_SLOW_MS=250
VIEW_OBSERVABILITY=true

# Development can keep file watching. Production should use a precompiled manifest.
VIEW_WATCH=true
VIEW_MANIFEST=false


# -----------------------------------------------------------------------------
# RawNode Live — local development
# -----------------------------------------------------------------------------

LIVE_SECRET=replace_with_a_long_random_secret
LIVE_BOOT_SUMMARY=true
LIVE_INTERNAL_ROUTES=true
LIVE_HEALTH_ROUTE=true
LIVE_METRICS_ROUTE=true

LIVE_CLUSTER_ENABLED=false
# LIVE_CLUSTER_ENABLED=true
# LIVE_CLUSTER_CHANNEL=rawnode:live


LIVE_TRACE=false


# -----------------------------------------------------------------------------
# Console / CLI
# -----------------------------------------------------------------------------

CONSOLE_ENABLED=true
CONSOLE_BOOT_SUMMARY=true
CONSOLE_FAIL_FAST=false
CONSOLE_AUTO_DISCOVER=true
CONSOLE_DISCOVER_PATHS=src/console/commands,app/Console/Commands,app/Commands
CONSOLE_DISCOVER_RECURSIVE=true
CONSOLE_PROVIDER_COMMANDS=true
CONSOLE_TAG_COMMANDS=true
CONSOLE_HEALTH_ON_BOOT=false


# -----------------------------------------------------------------------------
# SDSPA / Server Driven Single Page Application
# -----------------------------------------------------------------------------


SDSPA_ENABLED=true
SDSPA_BOOT_SUMMARY=true
SDSPA_FAIL_FAST=false
SDSPA_LAYOUT=layouts.app
SDSPA_TARGET="#app"
SDSPA_LAYOUT_TARGET="#rn-layout"
SDSPA_PRESERVE_SCROLL=true
SDSPA_MORPH=true
SDSPA_LAYOUT_ON_SPA=true
SDSPA_TITLE_STRATEGY=server
SDSPA_HEAD=true
SDSPA_HEAD_ATTR=data-rn-head
SDSPA_HEAD_MANAGE_ATTR=data-rn-spa-head
SDSPA_REGIONS=
SDSPA_MIDDLEWARE=
SDSPA_NAVIGATION=true
SDSPA_LINKS=true
SDSPA_FORMS=true
SDSPA_ALLOWED_PREFIXES=/
SDSPA_DENY=/admin/impersonate
SDSPA_CLIENT_SCRIPT=/assets/js/rawnode-sdspa.js
SDSPA_DIAGNOSTICS=false
SDSPA_INTERNAL_ROUTES=false


# -----------------------------------------------------------------------------
# RawNode Colors — local development
# -----------------------------------------------------------------------------

COLORS_ENABLED=true
COLORS_PROFILE=compat
COLORS_FORCE_LEVEL=auto
COLORS_LEGACY=true
COLORS_OPTIMIZE_PIPELINES=false

COLORS_SECURITY_MODE=compat
COLORS_ALLOW_TRUSTED_ANSI=true
COLORS_ALLOW_RELATIVE_LINKS=true
COLORS_LINK_PROTOCOLS=http:,https:,mailto:,tel:
COLORS_MAX_TEXT_BYTES=8388608
COLORS_MAX_URL_BYTES=16384
COLORS_BLOCK_BIDI=true

COLORS_DYNAMIC_STYLE_CACHE=256
COLORS_PARSED_COLOR_CACHE=1024
COLORS_COMPILED_STYLE_CACHE=2048

COLORS_METRICS=true
COLORS_METRICS_PREFIX=rawnode_colors
COLORS_METRICS_HISTORY=256

COLORS_HOOK_ERROR_POLICY=isolate
COLORS_HOOK_MAX_DEPTH=32
COLORS_PLUGIN_DUPLICATE=reject

COLORS_TERMINAL_HIGH_WATER_MARK=4194304
COLORS_TERMINAL_MAX_ITEMS=10000
COLORS_TERMINAL_OVERFLOW=coalesce
COLORS_TERMINAL_FPS=30
COLORS_RENDER_BUDGET_MS=6
COLORS_DRAIN_TIMEOUT_MS=30000
COLORS_AUTO_UNREF=true
COLORS_MANAGE_SIGNALS=false

COLORS_THEME=default

COLORS_LOG_FORMATTER=true
COLORS_LOG_AUTO_INSTALL=false
COLORS_LOG_MODE=auto
COLORS_LOG_STREAM=stdout
COLORS_LOG_TIMESTAMP=true
COLORS_LOG_UPPERCASE_LEVEL=true
COLORS_LOG_MAX_DEPTH=8

COLORS_EAGER=true
COLORS_FAIL_FAST=false
COLORS_STRICT_CONFIG=false
COLORS_BOOT_SUMMARY=true
COLORS_EXPOSE_GLOBAL=true
COLORS_EXPOSE_COLOR_GLOBAL=false
COLORS_OVERWRITE_GLOBALS=false
COLORS_APP_HELPERS=true
COLORS_REGISTER_COMMANDS=true
COLORS_EVENTS=true
COLORS_FORWARD_HOOKS=true
COLORS_HEALTH_CHECK_ON_BOOT=true
COLORS_FAIL_ON_UNHEALTHY=false
COLORS_SHUTDOWN_TIMEOUT_MS=5000
COLORS_WARN_UNSAFE_PRODUCTION=true

# Recommended production overrides:
# COLORS_PROFILE=safe
# COLORS_SECURITY_MODE=safe
# COLORS_OPTIMIZE_PIPELINES=true
# COLORS_FAIL_FAST=true
# COLORS_STRICT_CONFIG=true
# COLORS_BOOT_SUMMARY=false
# COLORS_FAIL_ON_UNHEALTHY=true


TEST_ENABLED=true
TEST_EAGER=false
TEST_FAIL_FAST=false
TEST_ALLOW_PRODUCTION=false
TEST_MODULE="#test"
TEST_ISOLATION=file
TEST_STRICT_NON_BLOCKING=audit
TEST_LEAK_MODE=warn


# =============================================================================
# RawNode Editor Provider health/readiness settings
# =============================================================================

# Keep Mongo and Editor startup policy consistent. In an enterprise deployment,
# a mandatory editor database must fail at the Mongo provider, not continue in a
# half-ready state and fail later in EditorServiceProvider.

EDITOR_ENABLED=true
EDITOR_FAIL_FAST=true
EDITOR_HEALTH_CHECK_ON_BOOT=true

# At least as large as MONGO_READY_TIMEOUT_MS because Editor may join an existing
# Mongo connection attempt started by MongoServiceProvider.
EDITOR_HEALTH_TIMEOUT_MS=15000
EDITOR_HEALTH_RETRIES=2
EDITOR_HEALTH_RETRY_DELAY_MS=500

# Enterprise profile: verify every enabled durable subsystem and post-boot realtime.
EDITOR_HEALTH_REQUIRED_CHECKS=repository,history,outbox,schema,realtime
EDITOR_HEALTH_FAIL_ON_DEGRADED=true
EDITOR_HEALTH_LOG_DETAILS=true
EDITOR_RECONCILE_MONGO_FACADE=true

EDITOR_REQUIRE_MONGO=true
EDITOR_REQUIRE_EVENTS=true
EDITOR_REQUIRE_ROUTER=true
EDITOR_REQUIRE_REALTIME_SERVER=true
EDITOR_REQUIRE_CACHE=true
EDITOR_REQUIRE_AUTHORIZATION_INTEGRATION=true

# Keep side-effectful workers enabled only when their dependencies are mandatory.
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true
EDITOR_REALTIME=true

# -----------------------------------------------------------------------------
# Development-only degraded boot (do not use for enterprise/production traffic)
# -----------------------------------------------------------------------------
# MONGO_FAIL_FAST=false
# EDITOR_FAIL_FAST=false
# EDITOR_HEALTH_CHECK_ON_BOOT=false
# EDITOR_OUTBOX_WORKER=false
# EDITOR_REALTIME=false


# # RawNode Editor foundation-provider controls.
# # Your existing EDITOR_PROFILE / security / tenancy / outbox values remain unchanged.

# EDITOR_ENABLED=true
# EDITOR_FAIL_FAST=true
# EDITOR_BOOT_SUMMARY=true
# EDITOR_HEALTH_CHECK_ON_BOOT=true
# EDITOR_HEALTH_TIMEOUT_MS=5000
# EDITOR_SHUTDOWN_TIMEOUT_MS=10000

# # Required enterprise integrations.
# EDITOR_REQUIRE_MONGO=true
# EDITOR_REQUIRE_EVENTS=true
# EDITOR_REQUIRE_ROUTER=true
# EDITOR_REQUIRE_REALTIME_SERVER=true
# EDITOR_REQUIRE_CACHE=true
# EDITOR_REQUIRE_AUTHORIZATION_INTEGRATION=true

# # Resolve and validate the engine during boot.
# EDITOR_EAGER_ENGINE=true

# # Avoid mutable process-global state in production.
# EDITOR_EXPOSE_GLOBAL=false
# EDITOR_STRICT_CONFIG=true


# EDITOR_PROFILE=compat
# ##EDITOR_PROFILE=production
# EDITOR_REQUIRE_AUTH=false
# EDITOR_AUTHORIZATION_DEFAULT=deny
# EDITOR_TENANCY=true
# EDITOR_TENANCY_REQUIRED=true
# EDITOR_ATOMIC=true
# EDITOR_OUTBOX=true
# EDITOR_OUTBOX_WORKER=true
# EDITOR_REALTIME=true
# EDITOR_REQUIRE_MEMBERSHIP=true
# EDITOR_AUDIT=true
# EDITOR_OBSERVABILITY=true


# -----------------------------------------------------------------------------
# RawNode UDP — local development / compatibility profile
# -----------------------------------------------------------------------------

UDP_ENABLED=true
UDP_DEFAULT_SERVER=default
UDP_PROFILE=compat
UDP_EAGER=false
UDP_AUTO_LISTEN=false
UDP_FAIL_FAST=false
UDP_BOOT_SUMMARY=true
UDP_STRICT_CONFIG=false
UDP_REQUIRED=false

# UDP may use the same numeric port as HTTP because UDP and TCP are distinct
# transport protocols. Use UDP_PORT=0 in tests to request an ephemeral port.
UDP_HOST=0.0.0.0
UDP_PORT=3000
UDP_TYPE=udp4
UDP_REUSE_ADDR=true
UDP_IPV6_ONLY=false
UDP_MAX_PACKET_BYTES=8kb
# UDP_RECV_BUFFER_SIZE=4mb
# UDP_SEND_BUFFER_SIZE=4mb

# Sessions / peer reliability / bounded memory
UDP_SESSION_TICK_INTERVAL_MS=25
UDP_SESSION_CLEANUP_INTERVAL_MS=5000
UDP_SESSION_IDLE_TIMEOUT_MS=60000
UDP_SESSION_MAX_CLEANUP_PER_RUN=2000
UDP_MAX_SESSIONS=10000

UDP_PEER_MAX_CHUNK_SIZE=1024
UDP_PEER_MAX_MESSAGE_SIZE=256kb
UDP_PEER_MAX_PENDING=256
UDP_PEER_MAX_QUEUE=2048
UDP_PEER_MAX_RETRIES=8
UDP_PEER_INITIAL_RTO_MS=200
UDP_PEER_MIN_RTO_MS=60
UDP_PEER_MAX_RTO_MS=2000
UDP_PEER_ACK_DELAY_MS=15
UDP_PEER_REORDER_WINDOW=64

UDP_REASSEMBLY_TIMEOUT_MS=5000
UDP_MAX_REASSEMBLY_BUCKETS=128
UDP_MAX_REASSEMBLY_PARTS=256
UDP_MAX_REASSEMBLY_BYTES=256kb
UDP_MAX_JSON_BYTES=64kb
UDP_MAX_PAYLOAD_BYTES=256kb
UDP_MEMORY_BUDGET_BYTES=64mb

# Stateless cookie handshake and anti-amplification.
# Local development can reference APP_KEY. Production should use an independent,
# rotated UDP_HANDSHAKE_SECRET with at least 32 random bytes.
UDP_HANDSHAKE_MODE=compat
UDP_HANDSHAKE_SECRET=IYdaR9kim0QohGbP61d6qYrdo-LfnEU3fmIzvlCrMuA
UDP_HANDSHAKE_BIND_PORT=true


UDP_HANDSHAKE_RATE_WINDOW_MS=1000
UDP_HANDSHAKE_RATE_MAX=20
UDP_HANDSHAKE_RATE_MAX_ENTRIES=65536
UDP_AMPLIFICATION_MAX_FACTOR=3
UDP_AMPLIFICATION_MAX_BYTES=64kb

# Application framing remains backwards-compatible with current JSON clients.
UDP_CODEC_MODE=auto
UDP_ALLOW_LEGACY_JSON=true

# AEAD is opt-in locally. Configure a dedicated rotation set before enabling.
UDP_ENCRYPTION_ENABLED=false
UDP_ENCRYPTION_REQUIRED=false
UDP_ENCRYPTION_ALGORITHM=aes-256-gcm
# UDP_ENCRYPTION_SECRETS=replace-with-primary-secret,replace-with-previous-secret
# UDP_ENCRYPTION_SECRETS_JSON=[{"id":"2026-07","secret":"..."},{"id":"2026-06","secret":"..."}]
UDP_ENCRYPTION_ACTIVE_KEY_ID=0
UDP_ENCRYPTION_BIND_HANDSHAKE=prefer
UDP_ENCRYPTION_REQUIRE_VALIDATED=true
UDP_ENCRYPTION_REPLAY_WINDOW=64
UDP_ENCRYPTION_MAX_KEY_ATTEMPTS=4

# Compression stays disabled by default to avoid event-loop CPU spikes and
# compression-oracle risks. Enable only for payloads that benefit measurably.
UDP_COMPRESSION_ENABLED=false
UDP_COMPRESSION_ALGORITHM=deflateRaw
UDP_COMPRESSION_ALLOW_BROTLI=true
UDP_COMPRESSION_LEVEL=1
UDP_COMPRESSION_MIN_BYTES=1024
UDP_COMPRESSION_MAX_SYNC_BYTES=32kb
UDP_COMPRESSION_MIN_SAVINGS=32
UDP_COMPRESSION_MAX_INFLATE_BYTES=64kb
UDP_COMPRESSION_REQUIRE_ENCRYPTION=false

# Client lifecycle and bounded pre-connect outbox
UDP_CLIENT_TIMEOUT_MS=5000
UDP_CLIENT_KEEP_ALIVE_MS=2000
UDP_CLIENT_RECONNECT=true
UDP_CLIENT_MAX_RETRIES=5
UDP_CLIENT_TICK_INTERVAL_MS=25
UDP_CLIENT_HANDSHAKE_RETRY_MS=300
UDP_CLIENT_AUTO_CONNECT=false
UDP_CLIENT_OUTBOX_MAX_ITEMS=2048
UDP_CLIENT_OUTBOX_MAX_BYTES=8mb

# Observability, health, events, and artisan-like commands
UDP_OBSERVABILITY=true
UDP_METRICS=true
UDP_METRICS_PREFIX=rawnode_udp_provider
UDP_METRICS_MAX_SERIES=256
UDP_HEALTH=true
UDP_HEALTH_CHECK_ON_BOOT=false
UDP_HEALTH_TIMEOUT_MS=2000
UDP_LOG_ERRORS=true
UDP_LOG_VALIDATED=false
UDP_CAPTURE_PAYLOADS=false

UDP_EVENTS=true
UDP_LIFECYCLE_EVENTS=true
UDP_PEER_EVENTS=true
UDP_ERROR_EVENTS=true
UDP_INBOUND_EVENTS=true
UDP_LEGACY_EVENTS=true
UDP_EVENT_INCLUDE_PEER=false
UDP_EVENT_INCLUDE_PAYLOADS=false

UDP_DIAGNOSTICS=true
UDP_REGISTER_COMMANDS=true
UDP_REDACT_DIAGNOSTICS=true
UDP_PING_ROUTE=true
UDP_PING_PATH=ping
UDP_SLASH_PING_ROUTE=true

# Graceful lifecycle
UDP_LISTEN_TIMEOUT_MS=15000
UDP_SHUTDOWN_TIMEOUT_MS=10000
UDP_CLOSE_CLIENTS=true

# Cluster mode: none | reuse-port | redis-lease
UDP_CLUSTER_ENABLED=false
UDP_CLUSTER_MODE=none
UDP_CLUSTER_REQUIRED=false
UDP_CLUSTER_REDIS_BINDING=redis
UDP_CLUSTER_LEASE_PREFIX=rawnode:udp:lease:
UDP_CLUSTER_LEASE_TTL_MS=15000
UDP_CLUSTER_RENEW_INTERVAL_MS=5000
UDP_CLUSTER_REACQUIRE_MS=2000
UDP_CLUSTER_FAIL_OPEN=false

# Recommended production overrides after rotating all application secrets:
# UDP_PROFILE=production
# UDP_AUTO_LISTEN=true
# UDP_FAIL_FAST=true
# UDP_STRICT_CONFIG=true
# UDP_REQUIRED=true
# UDP_HANDSHAKE_MODE=required
# UDP_HANDSHAKE_SECRET=<independent-32+-byte-random-secret>
# UDP_CODEC_MODE=auto
# UDP_ALLOW_LEGACY_JSON=true               # set false after all clients migrate
# UDP_ENCRYPTION_ENABLED=true
# UDP_ENCRYPTION_REQUIRED=true
# UDP_ENCRYPTION_SECRETS=<primary>,<previous>
# UDP_ENCRYPTION_BIND_HANDSHAKE=require
# UDP_COMPRESSION_REQUIRE_ENCRYPTION=true
# UDP_MAX_SESSIONS=100000
# UDP_INBOUND_EVENTS=false
# UDP_CLUSTER_ENABLED=true                 # only for multi-worker/multi-node deployments
# UDP_CLUSTER_MODE=redis-lease             # or reuse-port when worker affinity is guaranteed
# UDP_CLUSTER_REQUIRED=true


# -----------------------------------------------------------------------------
# RawNode PM — Application Runtime Integration
# -----------------------------------------------------------------------------

RAWNODE_PM_ENABLED=true
RAWNODE_PM_STRICT_CONFIG=false
RAWNODE_PM_FAIL_FAST=false
RAWNODE_PM_BOOT_SUMMARY=true

# RAWNODE_PM_MANAGED is injected by RawNode PM. Do not set it manually.
RAWNODE_PM_RUNTIME_REQUIRED=false
RAWNODE_PM_AUTO_READY=false
RAWNODE_PM_AUTO_READY_PROTOCOLS=false
# RAWNODE_PM_READY_PROTOCOLS=http,websocket,tcp,udp

RAWNODE_PM_CAPTURE_SIGNALS=true
RAWNODE_PM_AUTO_EXIT=true
RAWNODE_PM_TELEMETRY_INTERVAL=2000
RAWNODE_PM_EVENT_LOOP_RESOLUTION_MS=20
RAWNODE_PM_RUNTIME_HEALTH_TIMEOUT_MS=5000
RAWNODE_PM_RUNTIME_SHUTDOWN_TIMEOUT_MS=10000
RAWNODE_PM_INCIDENT_DIR=storage/framework/pm/incidents

RAWNODE_PM_REGISTER_RESOURCES=true
RAWNODE_PM_RESOURCES=http,mongo,redis,cache,session,websocket,tcp,udp,view,events
RAWNODE_PM_REQUIRED_RESOURCES=

RAWNODE_PM_AUTO_TRACK_SERVERS=true
RAWNODE_PM_AUTO_TRACK_HTTP=true
RAWNODE_PM_TRACK_PROTOCOL_EVENTS=true

RAWNODE_PM_CONTROL=true
RAWNODE_PM_CONTROL_REQUIRED=false
RAWNODE_PM_CONTROL_AUTO_START=false
RAWNODE_PM_CONTROL_PING_ON_BOOT=false
RAWNODE_PM_CONTROL_TIMEOUT_MS=10000
RAWNODE_PM_CONTROL_PING_TIMEOUT_MS=750
RAWNODE_PM_CONTROL_START_TIMEOUT_MS=10000
RAWNODE_PM_CONTROL_MAX_FRAME_BYTES=1048576

RAWNODE_PM_COMMANDS=true
RAWNODE_PM_EVENTS=true
RAWNODE_PM_FORWARD_PACKETS=true
RAWNODE_PM_FORWARD_METRICS=false
RAWNODE_PM_LOG_RUNTIME_ERRORS=true

RAWNODE_PM_READINESS=true
RAWNODE_PM_READINESS_CRITICAL=false
RAWNODE_PM_CONTROL_READINESS=false
RAWNODE_PM_CONTROL_READINESS_CRITICAL=false
RAWNODE_PM_READINESS_TIMEOUT_MS=5000


# =============================================================================
# RawNode Logger — Enterprise Configuration
# Append this section to the application .env and adjust per environment.
# =============================================================================

# Core
LOG_ENABLED=true
LOG_PROFILE=v1
LOG_LEVEL=debug
LOG_CHANNEL=stack
LOG_SERVICE="${APP_NAME}"
LOG_MODE=json

# Provider lifecycle
LOG_STRICT_CONFIG=false
LOG_FAIL_FAST=false
LOG_BOOT_SUMMARY=true
LOG_HEALTH_CHECK_ON_BOOT=false
LOG_READY_TIMEOUT_MS=10000
LOG_FLUSH_TIMEOUT_MS=5000
LOG_SHUTDOWN_TIMEOUT_MS=10000
LOG_GLOBALS=true
LOG_DOCTOR_ON_BOOT=false
LOG_DOCTOR_FAIL_FAST=false
LOG_REOPEN_ON_SIGHUP=false

# Context and security
LOG_CONTEXT=true
LOG_REDACT=true
LOG_SANITIZE=true
LOG_STRIP_ANSI=false
LOG_REDACTION_REPLACEMENT="[REDACTED]"
LOG_REDACTION_PATHS=

# Bounded asynchronous delivery
LOG_QUEUE_MAX_ITEMS=20000
LOG_QUEUE_MAX_BYTES=67108864
LOG_QUEUE_OVERFLOW=severity-aware
LOG_QUEUE_BUDGET_MS=6
LOG_QUEUE_MAX_PER_SLICE=1000
LOG_QUEUE_FLUSH_TIMEOUT_MS=5000
LOG_WRITE_TIMEOUT_MS=10000
LOG_TRANSPORT_RETRIES=2
LOG_RETRY_DELAY_MS=50
LOG_RETRY_MAX_DELAY_MS=2000
LOG_CIRCUIT_THRESHOLD=5
LOG_CIRCUIT_RESET_MS=30000

# Console channel
LOG_CONSOLE_ENABLED=true
LOG_CONSOLE_LEVEL=
LOG_CONSOLE_JSON=false
LOG_COLORS=true
LOG_PREFIX="[${APP_NAME}] "
LOG_SUFFIX=

# Asynchronous rotating file channel
LOG_FILE_ENABLED=false
LOG_DIRECTORY=storage/logs
LOG_FILE_NAME=application.log
LOG_FILE_LEVEL=
LOG_FILE_MAX_BYTES=26214400
LOG_ROTATE_INTERVAL_MS=86400000
LOG_COMPRESS=true
LOG_FILE_FSYNC=false
LOG_RETENTION_FILES=14
LOG_RETENTION_AGE_MS=1209600000
LOG_RETENTION_BYTES=2147483648

# Tamper-evident audit channel
# Keep disabled until LOG_AUDIT_SECRET is a real, independently managed secret.
LOG_AUDIT_ENABLED=false
LOG_AUDIT_LEVEL=notice
LOG_AUDIT_DIRECTORY=storage/logs/audit
LOG_AUDIT_FILE=audit.ndjson
LOG_AUDIT_SECRET=
LOG_AUDIT_KEY_ID=primary
LOG_AUDIT_FSYNC=true
LOG_AUDIT_RETENTION_FILES=90
LOG_AUDIT_RETENTION_AGE_MS=7776000000

# Redis Streams channel
LOG_REDIS_ENABLED=false
LOG_REDIS_BINDING=redis
LOG_REDIS_STREAM=rawnode:logs
LOG_REDIS_MAX_LENGTH=100000
LOG_REDIS_APPROXIMATE=true

# Remote HTTP batch channel
LOG_REMOTE_HTTP_ENABLED=false
LOG_REMOTE_HTTP_URL=
LOG_REMOTE_HTTP_BATCH_SIZE=250
LOG_REMOTE_HTTP_FLUSH_MS=1000
LOG_REMOTE_HTTP_TIMEOUT_MS=10000

# TCP / TLS collector channel
LOG_TCP_ENABLED=false
LOG_TCP_TLS=false
LOG_TCP_HOST=127.0.0.1
LOG_TCP_PORT=0
LOG_TCP_RECONNECT=true

# UDP collector channel
LOG_UDP_ENABLED=false
LOG_UDP_HOST=127.0.0.1
LOG_UDP_PORT=0
LOG_UDP_MAX_PACKET_BYTES=61440

# Optional explicit stack membership. Disabled or undefined channels are ignored.
# LOG_STACK_CHANNELS=console,daily,audit,redis,remote-http,tcp,udp

# Process-level failures
LOG_PROCESS_ERRORS=true
LOG_CAPTURE_UNCAUGHT=true
LOG_CAPTURE_REJECTIONS=true
LOG_CAPTURE_WARNINGS=true
LOG_EXIT_ON_UNCAUGHT=false
LOG_PROCESS_FLUSH_TIMEOUT_MS=5000

# HTTP request correlation
LOG_HTTP_ENABLED=true
LOG_HTTP_REQUEST_LEVEL=info
LOG_HTTP_RESPONSE_LEVEL=info
LOG_HTTP_ERROR_LEVEL=error
LOG_HTTP_REQUEST_ID_HEADER=x-request-id
LOG_HTTP_REQUESTS=true
LOG_HTTP_RESPONSES=true
LOG_HTTP_HEADERS=false

# Event bridge
LOG_EVENTS_ENABLED=false
LOG_EVENTS_CHANNEL=events

# Metrics
LOG_METRICS=true
LOG_METRICS_PREFIX=rawnode_logger

# Bootstrap logger, available before ConfigServiceProvider completes
LOG_BOOTSTRAP_LEVEL=debug
LOG_BOOTSTRAP_PREFIX="[RawNode] "

# -----------------------------------------------------------------------------
# Recommended production overrides
# -----------------------------------------------------------------------------
# LOG_PROFILE=production
# LOG_LEVEL=info
# LOG_MODE=object
# LOG_STRICT_CONFIG=true
# LOG_FAIL_FAST=true
# LOG_HEALTH_CHECK_ON_BOOT=true
# LOG_DOCTOR_ON_BOOT=true
# LOG_DOCTOR_FAIL_FAST=true
# LOG_CONSOLE_JSON=true
# LOG_COLORS=false
# LOG_CAPTURE_WARNINGS=false
# LOG_STRIP_ANSI=true
# LOG_REOPEN_ON_SIGHUP=true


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
STRIPE_SANDBOX_API_KEY=
STRIPE_API_KEY=
STRIPE_API_VERSION=
STRIPE_WEBHOOK_SECRET=
# Rotation format: primary first, then previous active secrets.
STRIPE_WEBHOOK_SECRETS=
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

# Use an independent secret; never reuse APP_KEY for payment encryption.
PAYMENT_ENCRYPTION_KEY=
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

# -----------------------------------------------------------------------------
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


# -----------------------------------------------------------------------------
# RawNode TCP — local development / compatibility profile
# -----------------------------------------------------------------------------
# Registration is socket-lazy. TCP_AUTO_START=false means loading the provider,
# health bindings, commands, and diagnostics does not bind a port.
#
# Named connection overrides use:
#   TCP_<CONNECTION>_<KEY>=...
# Example:
#   TCP_INTERNAL_HOST=127.0.0.1
#   TCP_INTERNAL_PORT=7100
# The named connection itself is declared in config/tcp.js.

TCP_ENABLED=true
TCP_REQUIRED=false
TCP_CONNECTION=default
TCP_PROFILE=compat
TCP_TYPE=server
TCP_SKIN=socket

TCP_EAGER_PREPARE=false
TCP_AUTO_START=false
TCP_AUTO_CONNECT=false
TCP_FAIL_FAST=false
TCP_BOOT_SUMMARY=true
TCP_STRICT_CONFIG=false

TCP_HOST=0.0.0.0
TCP_PORT=7070
TCP_BACKLOG=511

# Socket and admission lifecycle
TCP_PAUSE_ON_CONNECT=true
TCP_ALLOW_HALF_OPEN=false
TCP_NO_DELAY=true
TCP_KEEP_ALIVE=true
TCP_KEEP_ALIVE_DELAY_MS=30000
TCP_SOCKET_TIMEOUT_MS=120000
TCP_MAX_CONNECTIONS=0
TCP_MAX_CONNECTIONS_PER_IP=0
TCP_MAX_NEW_CONNECTIONS_PER_IP=0
TCP_NEW_CONNECTION_WINDOW_MS=1000
TCP_MAX_RATE_LIMIT_ENTRIES=65536
TCP_RATE_LIMIT_ENTRY_TTL_MS=60000
TCP_ADMISSION_TIMEOUT_MS=10000
TCP_DRAIN_TIMEOUT_MS=10000
TCP_FORCE_CLOSE_TIMEOUT_MS=2000
TCP_UNREF_TIMERS=false

# Bounded transport memory and backpressure
TCP_MAX_FRAME_BYTES=8mb
TCP_MAX_QUEUE_BYTES_PER_SOCKET=16mb
TCP_MAX_QUEUE_ITEMS_PER_SOCKET=10000
TCP_MAX_SOCKET_WRITABLE_BYTES=64mb
TCP_MAX_INGRESS_BYTES_PER_SOCKET=32mb
TCP_MAX_INGRESS_FRAMES_PER_SOCKET=10000
TCP_INGRESS_HIGH_WATER_BYTES=16mb
TCP_INGRESS_LOW_WATER_BYTES=8mb
TCP_MAX_GLOBAL_BUFFERED_BYTES=0
TCP_OVERFLOW_POLICY=disconnect

# Protocol, ACKs, handlers, rooms, and abuse controls
TCP_WIRE_FORMAT=object
TCP_MAX_EVENT_NAME_LENGTH=128
TCP_MAX_EVENTS_PER_SECOND=0
TCP_MAX_BYTES_PER_SECOND=0
TCP_MAX_PENDING_ACKS=10000
TCP_ACK_TIMEOUT_MS=10000
TCP_HANDSHAKE_TIMEOUT_MS=10000
TCP_MESSAGE_TIMEOUT_MS=30000
TCP_ON_VIOLATION=disconnect
TCP_HANDLER_MODE=serial
TCP_MAX_CONCURRENT_HANDLERS=1
TCP_MAX_ROOMS_PER_SOCKET=0
TCP_CLUSTER_BROADCAST=true

# Negotiated compression. Disabled locally unless explicitly exercised.
TCP_COMPRESSION_ENABLED=false
TCP_COMPRESSION_ADVERTISE=true
TCP_COMPRESSION_ALGORITHM=deflate-raw
TCP_COMPRESSION_THRESHOLD=1024
TCP_COMPRESSION_LEVEL=6
TCP_COMPRESSION_MAX_INPUT_BYTES=8mb
TCP_COMPRESSION_MAX_INFLATE_BYTES=8mb
TCP_COMPRESSION_MAX_RATIO=100
TCP_COMPRESSION_RATIO_GRACE_BYTES=64kb
TCP_COMPRESSION_MAX_CONCURRENT=8
TCP_COMPRESSION_MAX_QUEUED=1000
TCP_COMPRESSION_TIMEOUT_MS=10000

# Worker-thread JSON parsing/stringifying. Inline paths remain the default for
# small local workloads. Enable after measuring production payload sizes.
TCP_JSON_WORKER_ENABLED=false
TCP_JSON_WORKER_THRESHOLD=64kb
TCP_JSON_WORKER_POOL_SIZE=2
TCP_JSON_WORKER_MAX_PENDING=2000
TCP_JSON_WORKER_MAX_PENDING_BYTES=64mb
TCP_JSON_WORKER_TIMEOUT_MS=30000
TCP_JSON_WORKER_MAX_RESPAWNS=5
TCP_JSON_WORKER_UNREF=true

TCP_STRINGIFY_WORKER_ENABLED=false
TCP_STRINGIFY_WORKER_THRESHOLD=64kb
TCP_STRINGIFY_WORKER_POOL_SIZE=2
TCP_STRINGIFY_WORKER_MAX_PENDING=2000
TCP_STRINGIFY_WORKER_MAX_PENDING_BYTES=64mb
TCP_STRINGIFY_WORKER_TIMEOUT_MS=30000
TCP_STRINGIFY_WORKER_MAX_RESPAWNS=5
TCP_STRINGIFY_WORKER_UNREF=true

# Liveness
TCP_HEARTBEAT_ENABLED=false
TCP_HEARTBEAT_INTERVAL_MS=25000
TCP_HEARTBEAT_TIMEOUT_MS=60000

# Security / proxy identity
TCP_TRUST_PROXY=false
TCP_PROXY_PROTOCOL=false
TCP_REDACT=true

# TLS is opt-in locally. File material is loaded asynchronously during prepare.
TCP_TLS_ENABLED=false
TCP_TLS_MIN_VERSION=TLSv1.2
TCP_TLS_HONOR_CIPHER_ORDER=true
TCP_TLS_REQUEST_CERT=false
TCP_TLS_REJECT_UNAUTHORIZED=false
# TCP_TLS_KEY=storage/certs/tcp-key.pem
# TCP_TLS_CERT=storage/certs/tcp-cert.pem
# TCP_TLS_CA=storage/certs/ca.pem
# TCP_TLS_PFX=storage/certs/tcp.pfx
# TCP_TLS_PASSPHRASE=
# TCP_TLS_ALPN=rawnode-tcp/2,rawnode-tcp/3
# TCP_MTLS_REQUIRED=false

# Client defaults for named client/rpc-client connections
TCP_CLIENT_TYPE=tcp
TCP_CLIENT_CONNECT_TIMEOUT_MS=10000
TCP_CLIENT_RECONNECT=true
TCP_CLIENT_MAX_RETRIES=10
TCP_CLIENT_TLS_REJECT_UNAUTHORIZED=true

# Provider lifecycle, readiness, and observability
TCP_PREPARE_TIMEOUT_MS=10000
TCP_LISTEN_TIMEOUT_MS=15000
TCP_CONNECT_TIMEOUT_MS=15000
TCP_SHUTDOWN_TIMEOUT_MS=10000
TCP_HEALTH_CHECK_ON_BOOT=false
TCP_HEALTH_TIMEOUT_MS=2000
TCP_READINESS=true
TCP_READINESS_CRITICAL=false
TCP_READINESS_TIMEOUT_MS=2000

TCP_EVENTS=true
TCP_EVENT_BRIDGE=true
TCP_EVENT_PREFIX=tcp
TCP_LEGACY_EVENTS=true
TCP_LEGACY_PAYLOAD_EVENTS=true
TCP_LOG_ERRORS=true
TCP_LOG_PROTOCOL_ERRORS=true

TCP_OBSERVABILITY=true
TCP_METRICS=true
TCP_METRICS_PREFIX=rawnode_tcp_
TCP_METRICS_MAX_LABELS=1024
TCP_METRICS_MAX_LABEL_LENGTH=128
TCP_FLIGHT_RECORDER_LIMIT=256
TCP_DIAGNOSTICS=true
TCP_REGISTER_COMMANDS=true
TCP_REDACT_DIAGNOSTICS=true

# Test safety: tcp.listen() is skipped under APP_ENV=test unless the caller passes
# allowInTests:true or this explicit override is enabled.
TCP_ALLOW_IN_TESTS=false

# Recommended production overrides after TLS material and capacity sizing:
# TCP_PROFILE=enterprise
# TCP_TYPE=secure
# TCP_EAGER_PREPARE=true
# TCP_AUTO_START=true
# TCP_FAIL_FAST=true
# TCP_REQUIRED=true
# TCP_STRICT_CONFIG=true
# TCP_HEALTH_CHECK_ON_BOOT=true
# TCP_READINESS_CRITICAL=true
# TCP_BOOT_SUMMARY=false
# TCP_TLS_ENABLED=true
# TCP_TLS_KEY=/run/secrets/rawnode-tcp-key.pem
# TCP_TLS_CERT=/run/secrets/rawnode-tcp-cert.pem
# TCP_TLS_CA=/run/secrets/rawnode-tcp-ca.pem
# TCP_TLS_REJECT_UNAUTHORIZED=true
# TCP_MTLS_REQUIRED=true                    # only where client certificates are required
# TCP_LEGACY_PAYLOAD_EVENTS=false          # avoid raw application payloads on the event bus
# TCP_COMPRESSION_ENABLED=true             # enable only for measured workloads
# TCP_JSON_WORKER_ENABLED=true
# TCP_STRINGIFY_WORKER_ENABLED=true
# TCP_HEARTBEAT_ENABLED=true
# TCP_MAX_CONNECTIONS=100000
# TCP_MAX_CONNECTIONS_PER_IP=1000
# TCP_MAX_NEW_CONNECTIONS_PER_IP=100
# TCP_MAX_GLOBAL_BUFFERED_BYTES=512mb
# TCP_PROXY_PROTOCOL=true                  # only behind a trusted PROXY-protocol load balancer
# TCP_TRUST_PROXY=true                     # only when the upstream is controlled and validated

# =============================================================================
# RawNode WebSocket Enterprise Runtime
# =============================================================================
# Copy this block into .env. Keep each WS_* key defined only once: dotenv uses
# the last duplicate assignment, which can silently disable clustering.

# Core runtime
WS_ENABLED=true
WS_PROFILE=compat
WS_EAGER=false
WS_FAIL_FAST=false
WS_PATH=/
WS_NODE_ID=

# Handshake / origin policy
# Development examples:
WS_ALLOWED_ORIGINS=http://localhost:3000,https://mamaafricavip.com
WS_DENIED_ORIGINS=
WS_ALLOW_MISSING_ORIGIN=true
WS_SAME_ORIGIN_ONLY=false
WS_TRUST_PROXY=false
WS_COMPRESS=false

# Namespace policy
WS_DYNAMIC_NAMESPACES=true
WS_ALLOW_NAMESPACE_FROM_PATH=true
WS_NAMESPACE_QUERY_KEY=nsp
WS_ALLOWED_NAMESPACES=
WS_DENIED_NAMESPACES=
WS_MAX_NAMESPACES=0

# Capacity / admission
WS_MAX_CONNECTIONS=0
WS_MIDDLEWARE_TIMEOUT_MS=15000
WS_UPGRADE_RATE_LIMIT=0
WS_UPGRADE_RATE_WINDOW_MS=1000
WS_UPGRADE_RATE_MAX_KEYS=50000

# Wire and socket limits
WS_MAX_PACKET_BYTES=10mb
WS_MAX_EVENT_NAME_BYTES=256b
WS_MAX_ACK_ID_BYTES=64b
WS_ALLOW_RESERVED_EVENTS=true
WS_MAX_ROOMS=0
WS_MAX_SOCKETS_PER_ROOM=0
WS_ACK_TIMEOUT_MS=30000
WS_MAX_ACK_CALLBACKS=10000
WS_SOCKET_MAX_PACKET_BYTES=10mb
WS_SOCKET_MAX_BUFFER_BYTES=2mb
WS_SOCKET_MAX_BUFFER_MESSAGES=4096
WS_SOCKET_MAX_PAUSED_MESSAGES=256
WS_SOCKET_MAX_PAUSED_BYTES=2mb
WS_SOCKET_MAX_INBOUND_PER_WINDOW=0
WS_SOCKET_INBOUND_WINDOW_MS=1000
WS_CLOSE_ON_PROTOCOL_ERROR=false
WS_CLOSE_ON_BACKPRESSURE_OVERFLOW=true
WS_ACK_NO_LISTENER=false
WS_RECOVERY_ENABLED=false

# Redis used by cluster fanout, presence, and the RTC directory.
# Prefer WS_REDIS_URL in managed environments. Do not commit credentials.
WS_REDIS_URL=
WS_REDIS_HOST=127.0.0.1
WS_REDIS_PORT=6379
WS_REDIS_USERNAME=
WS_REDIS_PASSWORD=
WS_REDIS_DB=0
WS_REDIS_TLS=false
WS_REDIS_KEEP_ALIVE_DELAY_MS=1000
WS_REDIS_MAX_OFFLINE_QUEUE=4096

# Cross-node room broadcasts
WS_CLUSTER_ENABLED=false
WS_CLUSTER_REQUIRED=false
WS_CLUSTER_PREFIX=rawnode:
WS_CLUSTER_CHANNEL=ws:rooms
WS_CLUSTER_CHANNEL_PER_NAMESPACE=false
WS_CLUSTER_QUEUE_WHEN_NOT_READY=false
WS_CLUSTER_MAX_QUEUE_MESSAGES=4096
WS_CLUSTER_MAX_QUEUE_BYTES=8mb
WS_CLUSTER_MAX_PACKET_BYTES=2mb
WS_CLUSTER_MAX_DATA_BYTES=1mb
WS_CLUSTER_MAX_ROOM_BYTES=512b
WS_CLUSTER_SECRET=
WS_CLUSTER_SIGN_PACKETS=true
WS_CLUSTER_REQUIRE_SIGNED_PACKETS=false
WS_CLUSTER_ACCEPT_LEGACY_PACKETS=true
WS_CLUSTER_DEDUPE=true
WS_CLUSTER_DEDUPE_TTL_MS=30000
WS_CLUSTER_DEDUPE_MAX=20000
WS_CLUSTER_READY_TIMEOUT_MS=15000

# Distributed presence
WS_PRESENCE_ENABLED=false
WS_PRESENCE_REQUIRED=false
WS_PRESENCE_PREFIX=rawnode:
WS_PRESENCE_HEARTBEAT_MS=10000
WS_PRESENCE_NODE_TTL_MS=30000
WS_PRESENCE_CLEANUP_INTERVAL_MS=30000
WS_PRESENCE_PUBLISH_EVENTS=true

# Cross-node WebRTC peer lookup / direct signaling
WS_RTC_DIRECTORY_ENABLED=false
WS_RTC_DIRECTORY_REQUIRED=false
WS_RTC_DIRECTORY_PREFIX=rawnode:
WS_RTC_DIRECTORY_HEARTBEAT_MS=10000
WS_RTC_DIRECTORY_NODE_TTL_MS=30000
WS_RTC_DIRECTORY_PEER_TTL_MS=120000
WS_RTC_DIRECTORY_CLEANUP_INTERVAL_MS=30000
WS_RTC_DIRECTORY_PUBLISH_EVENTS=true
WS_RTC_DIRECTORY_EMIT_DIRECT_ERRORS=false

# WebRTC signaling
WS_WEBRTC_ENABLED=true
WS_WEBRTC_TOPOLOGY=mesh
WS_WEBRTC_OBSERVABLE=true
WS_WEBRTC_MAX_PEERS_PER_ROOM=64

# Optional STUN service
WS_STUN_ENABLED=false
WS_STUN_STRICT=true
WS_STUN_MAX_PACKET_BYTES=2048b
WS_STUN_ALLOW_PRIVATE_ADDRESSES=true
WS_STUN_RATE_LIMIT_ENABLED=true
WS_STUN_RATE_WINDOW_MS=1000
WS_STUN_RATE_MAX=240
WS_STUN_RATE_MAX_KEYS=8192
WS_STUN_AUTO_ATTACH_UDP=false
WS_STUN_LISTEN=false
WS_STUN_HOST=0.0.0.0
WS_STUN_PORT=3478

# Lifecycle
WS_AUTO_ATTACH_HTTP=true
WS_WAIT_FOR_DEPENDENCIES=false
WS_READY_TIMEOUT_MS=15000
WS_SHUTDOWN_TIMEOUT_MS=20000
WS_SHUTDOWN_CLOSE_CODE=1001
WS_SHUTDOWN_CLOSE_REASON="Server shutting down"

# Observability / operations
WS_OBSERVABILITY=true
WS_METRICS=true
WS_HEALTH=true
WS_REDACT_DIAGNOSTICS=true
WS_BOOT_SUMMARY=true
WS_CAPTURE_INBOUND_EVENTS=false
WS_CAPTURE_PAYLOADS=false
WS_METRICS_PREFIX=rawnode_ws_provider
WS_EVENTS=true
WS_EVENTS_LIFECYCLE=true
WS_EVENTS_CONNECTIONS=true
WS_EVENTS_INBOUND=false
WS_EVENTS_ERRORS=true
WS_HEALTH_CRITICAL=false
WS_DEPENDENCY_HEALTH_CRITICAL=false
WS_DIAGNOSTICS=true
WS_REGISTER_COMMANDS=true
WS_DIAGNOSTIC_ROUTES=false
WS_HEALTH_PATH=/internal/ws/health
WS_METRICS_PATH=/internal/ws/metrics

# ----------------------------------------------------------------------------
# Recommended production overrides
# ----------------------------------------------------------------------------
# WS_PROFILE=production
# WS_FAIL_FAST=true
# WS_ALLOWED_ORIGINS=https://mamaafricavip.com
# WS_ALLOW_MISSING_ORIGIN=false
# WS_DYNAMIC_NAMESPACES=false
# WS_ALLOW_NAMESPACE_FROM_PATH=false
# WS_MAX_CONNECTIONS=100000
# WS_MAX_NAMESPACES=256
# WS_UPGRADE_RATE_LIMIT=500
# WS_SOCKET_MAX_INBOUND_PER_WINDOW=500
# WS_WAIT_FOR_DEPENDENCIES=true
#
# When Redis-backed features are enabled in production:
# WS_CLUSTER_ENABLED=true
# WS_CLUSTER_REQUIRED=true
# WS_CLUSTER_SECRET=<at-least-32-bytes-of-random-high-entropy-material>
# WS_CLUSTER_REQUIRE_SIGNED_PACKETS=true
# WS_CLUSTER_ACCEPT_LEGACY_PACKETS=false
# WS_PRESENCE_ENABLED=true
# WS_PRESENCE_REQUIRED=true
# WS_RTC_DIRECTORY_ENABLED=true
# WS_RTC_DIRECTORY_REQUIRED=true


# =============================================================================
# RawNode BSON
# =============================================================================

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



