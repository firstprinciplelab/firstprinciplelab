Improve this prompt for the best outcome of our fs module examples and full usages : Provide full usage examples of our live module (rawnode-src-live-full-code.txt (server), rawnode-resources-assets-js-live-full-code.txt (browser)) (from very basic to advanced (production and enterprise)).  Here is .env.dev/48-live-sdspa.env: # 
# =============================================================================
# RawNode Live and SDSPA
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

LIVE_BOOT_SUMMARY=true
LIVE_INTERNAL_ROUTES=true
LIVE_HEALTH_ROUTE=true
LIVE_METRICS_ROUTE=true

LIVE_CLUSTER_ENABLED=false
# LIVE_CLUSTER_ENABLED=true
# LIVE_CLUSTER_CHANNEL=rawnode:live


LIVE_TRACE=false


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
