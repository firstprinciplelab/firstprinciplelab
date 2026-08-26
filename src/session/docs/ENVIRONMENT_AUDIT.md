# Session Environment Audit

## Supplied values

The reviewed environment is a development deployment with RawMongo enabled,
required, eagerly connected, and health-checked. Cache Redis is disabled.
Only four session-specific values were present: a development placeholder
secret, a blank domain, an explicitly non-secure cookie, and `SameSite=lax`.

## Required corrections

1. Remove or rotate the placeholder session secret. A defined `SESSION_SECRET`
   wins over `APP_KEY`, even when the latter is stronger.
2. Use `SESSION_COOKIE_SECURE=auto` locally and `true` in production.
3. Use canonical `SESSION_COOKIE_DOMAIN`; leave it blank for `__Host-` cookies.
4. Select an explicit store. RawMongo is the available durable service in the
   supplied environment.
5. Enable Mongo registry and revocation collections before cluster deployment.
6. Use v3 tokens and sidecar internal records under enterprise/production.
7. Enable fail-fast doctor/health gates only after migrations have run.

## Secret exposure notice

The supplied environment contains real-looking application, JWT, and service
secrets. Treat any secret shared through a chat transcript as exposed and rotate
it before production. The generated examples intentionally contain placeholders
and never reproduce supplied secret values.
