# Mama Africa VIP `.env` audit

## Result

The uploaded file contained **1122 active assignments** for **1082 unique keys**. It had **34 duplicate keys**, including **8 conflicts**. The cleaned file has **1086 assignments**, **1086 unique keys**, and **zero duplicates**.

The conflicting duplicate keys were: `MONGO_HEALTH_TIMEOUT_MS`, `MONGO_MAX_CONNECTING`, `MONGO_MAX_POOL_SIZE`, `MONGO_MIN_POOL_SIZE`, `MONGO_REDACT_FIELDS`, `WS_CLUSTER_ENABLED`, `WS_PRESENCE_ENABLED`, `WS_RTC_DIRECTORY_ENABLED`.

RawNode's dotenv parser stores assignments in an object as it reads the file, so the **last active assignment wins** inside one file. This makes duplicate blocks dangerous because a later section can silently reverse an earlier setting.

## Important corrections

- Consolidated all active `MONGO_*` settings into the first RawMongo block.
- Consolidated all active `WS_*` settings into the final WebSocket enterprise block.
- Kept local Redis-backed WebSocket clustering, presence, and RTC directory disabled.
- Preserved the effective local pool sizing: `2 / 20 / 4` for min/max/max-connecting.
- Disabled the high-volume Mongo application event bridge locally with `MONGO_EMIT_EVENTS=false` while retaining metrics and failure logging.
- Raised `MONGO_SLOW_COMMAND_MS` from `50` to `250` to make slow-command warnings actionable.
- Restored the full Mongo redaction field list.
- Made RawMongo's external Validator pass opt-in locally while preserving native RawMongo validation.
- Set `LIVE_TRACE=false` for normal local development.
- Quoted `PWA_THEME_COLOR`, `PWA_BACKGROUND_COLOR`, `SDSPA_TARGET`, and `SDSPA_LAYOUT_TARGET`; unquoted values beginning with `#` are parsed as comments and previously became empty strings.
- Removed two obsolete duplicate configuration blocks and one repeated Editor fallback block.

## Duplicate-key inventory

| Key | Conflict | Original occurrences | Cleaned value |
|---|---:|---|---|
| `MONGO_ENABLED` | No | line 50: `true`; line 628: `true` | `true` |
| `MONGO_EAGER_CONNECT` | No | line 52: `true`; line 844: `true` | `true` |
| `MONGO_FAIL_FAST` | No | line 53: `true`; line 845: `true` | `true` |
| `MONGO_BOOT_SUMMARY` | No | line 54: `true`; line 629: `true` | `true` |
| `MONGO_READY_TIMEOUT_MS` | No | line 55: `15000`; line 848: `15000` | `15000` |
| `MONGO_MIN_POOL_SIZE` | Yes | line 61: `1`; line 640: `2` | `2` |
| `MONGO_MAX_POOL_SIZE` | Yes | line 62: `10`; line 641: `20` | `20` |
| `MONGO_MAX_CONNECTING` | Yes | line 63: `2`; line 642: `4` | `4` |
| `MONGO_WAIT_QUEUE_TIMEOUT_MS` | No | line 64: `5000`; line 643: `5000` | `5000` |
| `MONGO_MAX_IDLE_TIME_MS` | No | line 65: `0`; line 636: `0` | `0` |
| `MONGO_RETRY_READS` | No | line 77: `false`; line 662: `false` | `false` |
| `MONGO_RETRY_WRITES` | No | line 78: `false`; line 663: `false` | `false` |
| `MONGO_RETRY_ATTEMPTS` | No | line 79: `0`; line 664: `0` | `0` |
| `MONGO_RETRY_BASE_DELAY_MS` | No | line 80: `25`; line 665: `25` | `25` |
| `MONGO_RETRY_MAX_DELAY_MS` | No | line 81: `1000`; line 666: `1000` | `1000` |
| `MONGO_OBSERVABILITY` | No | line 85: `true`; line 646: `true` | `true` |
| `MONGO_METRICS` | No | line 86: `true`; line 647: `true` | `true` |
| `MONGO_METRICS_PREFIX` | No | line 87: `rawnode_mongo`; line 648: `rawnode_mongo` | `rawnode_mongo` |
| `MONGO_EMIT_EVENTS` | No | line 88: `true`; line 649: `true` | `false` |
| `MONGO_LOG_COMMANDS` | No | line 89: `false`; line 650: `false` | `false` |
| `MONGO_LOG_SLOW_COMMANDS` | No | line 90: `true`; line 651: `true` | `true` |
| `MONGO_SLOW_COMMAND_MS` | No | line 92: `50`; line 652: `50` | `250` |
| `MONGO_REDACT_COMMANDS` | No | line 93: `true`; line 653: `true` | `true` |
| `MONGO_REDACT_FIELDS` | Yes | line 94: `password,pass,pwd,secret,token,accessToken,refreshToken,authorization,apiKey,api_key,privateKey,certificate,cert,ca,pfx,passphrase`; line 654: `password,pass,pwd,secret,token,accessToken,refreshToken,authorization,apiKey,api_key,privateKey` | `password,pass,pwd,secret,token,accessToken,refreshToken,authorization,apiKey,api_key,privateKey,certificate,cert,ca,pfx,passphrase` |
| `MONGO_HEALTH_CHECK_ON_BOOT` | No | line 97: `true`; line 657: `true`; line 846: `true` | `true` |
| `MONGO_HEALTH_PING` | No | line 98: `true`; line 658: `true`; line 847: `true` | `true` |
| `MONGO_HEALTH_TIMEOUT_MS` | Yes | line 99: `5000`; line 659: `2000`; line 849: `5000` | `5000` |
| `WS_CLUSTER_ENABLED` | Yes | line 568: `true`; line 697: `false`; line 1777: `false` | `false` |
| `WS_PRESENCE_ENABLED` | Yes | line 569: `true`; line 698: `false`; line 1798: `false` | `false` |
| `WS_RTC_DIRECTORY_ENABLED` | Yes | line 570: `true`; line 699: `false`; line 1807: `false` | `false` |
| `WS_RTC_DIRECTORY_HEARTBEAT_MS` | No | line 571: `10000`; line 1810: `10000` | `10000` |
| `WS_RTC_DIRECTORY_NODE_TTL_MS` | No | line 572: `30000`; line 1811: `30000` | `30000` |
| `WS_RTC_DIRECTORY_PEER_TTL_MS` | No | line 573: `120000`; line 1812: `120000` | `120000` |
| `LIVE_CLUSTER_ENABLED` | No | line 691: `false`; line 700: `false` | `false` |

## Secret handling

The cleaned local file intentionally preserves your current values so it can be used as a drop-in replacement. The safe `.env.example` blanks secret material. Since the uploaded file has been shared, rotate all active credentials and secrets before relying on them for production.

| Key | Status | Required action |
|---|---|---|
| `APP_KEY` | set | Rotate before production; existing sessions or signed values may be invalidated. |
| `HASH_PEPPER` | placeholder-or-weak | Replace through a planned password rehash/multi-pepper migration; do not change abruptly for existing users. |
| `JWT_SECRET` | set | Rotate before production; existing JWTs will no longer verify unless key rotation is supported. |
| `SESSION_SECRET` | placeholder-or-weak | Replace with high-entropy material; existing sessions will be invalidated. |
| `MAILGUN_API_KEY` | set | Rotate in Mailgun and update the deployment secret store. |
| `MAILGUN_SIGNING_KEY` | set | Rotate in Mailgun and update webhook verification configuration. |
| `LIVE_SECRET` | placeholder-or-weak | Replace with independent high-entropy material before exposing Live endpoints. |
| `UDP_HANDSHAKE_SECRET` | set | Rotate before production and coordinate with UDP clients. |

## Installation

1. Back up the current `.env`.
2. Copy `.env.cleaned.local` to the project root as `.env`.
3. Rotate the exposed/placeholder secrets.
4. Restart the Node process completely.
5. Run `node tools/env-audit.mjs .env`.

The included installer performs the backup and copy without printing secret values.
