---
title: RawNode SDSPA API Reference — Environment Variables
description: SDSPA and Studio environment variables.
docPath: sdspa/api/environment
docsSection: sdspa-api
tocDepth: 4
group: configuration-protocol
keywords: api, environment variables
---

# Environment Variables

This reference documents the current source contract for **Environment Variables**.

## Runtime variables
| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Consumed by the current SDSPA application configuration |
| `SDSPA_ALLOWED_METHODS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ALLOWED_ORIGINS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ALLOWED_PREFIXES` | Consumed by the current SDSPA application configuration |
| `SDSPA_ALLOW_CLASSIC_SCRIPTS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ALLOW_INLINE_SCRIPTS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ALLOW_INLINE_STYLES` | Consumed by the current SDSPA application configuration |
| `SDSPA_ANNOUNCE` | Consumed by the current SDSPA application configuration |
| `SDSPA_ASSET_ALLOWED_ORIGINS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ASSET_FAIL_FAST` | Consumed by the current SDSPA application configuration |
| `SDSPA_ASSET_MAX_PER_PAGE` | Consumed by the current SDSPA application configuration |
| `SDSPA_ASSET_MAX_RECORDS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ASSET_PATH_PREFIXES` | Consumed by the current SDSPA application configuration |
| `SDSPA_CACHE` | Consumed by the current SDSPA application configuration |
| `SDSPA_CACHE_MAX_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_CACHE_MAX_ENTRIES` | Consumed by the current SDSPA application configuration |
| `SDSPA_CACHE_TTL_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_CLIENT` | Consumed by the current SDSPA application configuration |
| `SDSPA_CLIENT_AUTOSTART` | Consumed by the current SDSPA application configuration |
| `SDSPA_CLIENT_SCRIPT` | Consumed by the current SDSPA application configuration |
| `SDSPA_COMPATIBILITY` | Consumed by the current SDSPA application configuration |
| `SDSPA_DENY` | Consumed by the current SDSPA application configuration |
| `SDSPA_DIAGNOSTICS` | Consumed by the current SDSPA application configuration |
| `SDSPA_DOCS_LAYOUT` | Consumed by the current SDSPA application configuration |
| `SDSPA_DOCS_LAYOUT_TARGET` | Consumed by the current SDSPA application configuration |
| `SDSPA_EDITOR_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_ENABLED` | Consumed by the current SDSPA application configuration |
| `SDSPA_FAIL_ON_CROSS_ORIGIN` | Consumed by the current SDSPA application configuration |
| `SDSPA_FORMS` | Consumed by the current SDSPA application configuration |
| `SDSPA_GLOBAL_MIDDLEWARE` | Consumed by the current SDSPA application configuration |
| `SDSPA_HISTORY` | Consumed by the current SDSPA application configuration |
| `SDSPA_HISTORY_RESTORE` | Consumed by the current SDSPA application configuration |
| `SDSPA_HISTORY_STATE_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_HYDRATION_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_IMAGE_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_INTERNAL_BASE` | Consumed by the current SDSPA application configuration |
| `SDSPA_INTERNAL_ROUTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_LAYOUT` | Consumed by the current SDSPA application configuration |
| `SDSPA_LAYOUT_ON_SPA` | Consumed by the current SDSPA application configuration |
| `SDSPA_LAYOUT_TARGET` | Consumed by the current SDSPA application configuration |
| `SDSPA_LINKS` | Consumed by the current SDSPA application configuration |
| `SDSPA_LIVE_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_MANIFEST_MAX_ASSETS` | Consumed by the current SDSPA application configuration |
| `SDSPA_MANIFEST_MAX_ROUTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MARKDOWN_COMPONENTS` | Consumed by the current SDSPA application configuration |
| `SDSPA_MARKDOWN_TOC` | Consumed by the current SDSPA application configuration |
| `SDSPA_MARKDOWN_TOC_DEPTH` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_HEADER_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_HTML_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_MANIFEST_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_PAGE_ASSETS` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_REGIONS` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_STATE_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MAX_TITLE_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_METRICS` | Consumed by the current SDSPA application configuration |
| `SDSPA_METRICS_HISTORY` | Consumed by the current SDSPA application configuration |
| `SDSPA_METRICS_PREFIX` | Consumed by the current SDSPA application configuration |
| `SDSPA_MIDDLEWARE` | Consumed by the current SDSPA application configuration |
| `SDSPA_MODULES_REQUIRED` | Consumed by the current SDSPA application configuration |
| `SDSPA_MODULE_PATH_PREFIXES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MODULE_PREFIXES` | Consumed by the current SDSPA application configuration |
| `SDSPA_MORPH` | Consumed by the current SDSPA application configuration |
| `SDSPA_MOUNT_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_MULTIPART` | Consumed by the current SDSPA application configuration |
| `SDSPA_OFFLINE` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_CONCURRENCY` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_HOVER_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_INTENT` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_MAX_BYTES` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_MAX_ENTRIES` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_MODE` | Consumed by the current SDSPA application configuration |
| `SDSPA_PREFETCH_TTL_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_PRESERVE_SCROLL` | Consumed by the current SDSPA application configuration |
| `SDSPA_PROFILE` | Consumed by the current SDSPA application configuration |
| `SDSPA_PROTOCOL_VERSION` | Consumed by the current SDSPA application configuration |
| `SDSPA_REDIRECT_LIMIT` | Consumed by the current SDSPA application configuration |
| `SDSPA_REDIRECT_ORIGINS` | Consumed by the current SDSPA application configuration |
| `SDSPA_REGIONS` | Consumed by the current SDSPA application configuration |
| `SDSPA_REJECT_INLINE_SCRIPTS` | Consumed by the current SDSPA application configuration |
| `SDSPA_REQUIRE_SCRIPT_NONCE` | Consumed by the current SDSPA application configuration |
| `SDSPA_SAME_ORIGIN` | Consumed by the current SDSPA application configuration |
| `SDSPA_SCRIPT_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_SCROLL_RESTORE` | Consumed by the current SDSPA application configuration |
| `SDSPA_SCROLL_TOP` | Consumed by the current SDSPA application configuration |
| `SDSPA_SECURITY_SAME_ORIGIN` | Consumed by the current SDSPA application configuration |
| `SDSPA_STYLE_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_TARGET` | Consumed by the current SDSPA application configuration |
| `SDSPA_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_TITLE_STRATEGY` | Consumed by the current SDSPA application configuration |
| `SDSPA_TRACE` | Consumed by the current SDSPA application configuration |
| `SDSPA_TRACE_CONSOLE` | Consumed by the current SDSPA application configuration |
| `SDSPA_TRACE_HISTORY` | Consumed by the current SDSPA application configuration |
| `SDSPA_UNMOUNT_TIMEOUT_MS` | Consumed by the current SDSPA application configuration |
| `SDSPA_UNSAFE_FORMS` | Consumed by the current SDSPA application configuration |
| `SDSPA_VIEW_ACCEPT_ALIASES` | Consumed by the current SDSPA application configuration |
| `SDSPA_VIEW_ALLOWED_FORMATS` | Consumed by the current SDSPA application configuration |
| `SDSPA_VIEW_FORMAT` | Consumed by the current SDSPA application configuration |
| `SDSPA_VIEW_INFER_EXTENSION` | Consumed by the current SDSPA application configuration |
| `SDSPA_VIEW_MAX_FORMATS` | Consumed by the current SDSPA application configuration |
| `SDSPA_WAIT_FOR_CRITICAL_IMAGES` | Consumed by the current SDSPA application configuration |
| `SDSPA_WAIT_FOR_STYLES` | Consumed by the current SDSPA application configuration |

## Studio variables
| Variable | Purpose |
| --- | --- |
| `SDSPA_APPLICATIONS_PATH` | Consumed by the current Studio configuration |
| `SDSPA_ASSETS_PATH` | Consumed by the current Studio configuration |
| `SDSPA_FORMS_PATH` | Consumed by the current Studio configuration |
| `SDSPA_IMPORTMAP_PATH` | Consumed by the current Studio configuration |
| `SDSPA_INTEGRATIONS_PATH` | Consumed by the current Studio configuration |
| `SDSPA_LAYOUTS_PATH` | Consumed by the current Studio configuration |
| `SDSPA_MODULES_PATH` | Consumed by the current Studio configuration |
| `SDSPA_MODULE_PREFIXES` | Consumed by the current Studio configuration |
| `SDSPA_PAGES_PATH` | Consumed by the current Studio configuration |
| `SDSPA_REGIONS_PATH` | Consumed by the current Studio configuration |
| `SDSPA_REJECT_INLINE_SCRIPTS` | Consumed by the current Studio configuration |
| `SDSPA_SECURITY_SAME_ORIGIN` | Consumed by the current Studio configuration |
| `SDSPA_STORIES_PATH` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_ALLOWED_ORIGINS` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_ENABLED` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_HOST` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MANIFEST_PATH` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MANIFEST_REQUIRED` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MANIFEST_VERIFY_ON_BOOT` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MAX_ASSETS` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MAX_DEFINITIONS` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MAX_PAGES` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MAX_PREVIEW_HTML_BYTES` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_MAX_STORIES` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_PORT` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_PREVIEW_PATH` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_REQUIRE_TOKEN` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_SNAPSHOT_PATH` | Consumed by the current Studio configuration |
| `SDSPA_STUDIO_STRICT` | Consumed by the current Studio configuration |
| `SDSPA_VIEWS_PATH` | Consumed by the current Studio configuration |

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Module Descriptor](/docs/1.x/sdspa/api/module-descriptor)
- [Configuration Reference](/docs/1.x/sdspa/api/configuration)
- [Protocol Versions and Media Types](/docs/1.x/sdspa/api/protocol)
- [Request and Response Headers](/docs/1.x/sdspa/api/headers)
