I have also been thinking: We have a a very powerful live (rawnode-live) with source : rawnode-src-live-full-code.txt (backend), rawnode-resources-assets-js-live-full-code.txt (frontend), together with our rawnode-view (rawnode-src-view-full-code.txt) and others (rawnode-src-events-full-code.txt, rawnode-src-ws-full-code.txt, rawnode-src-udp-full-code.txt, rawnode-src-tcp-full-code.txt, rawnode-src-http-full-code.txt, rawnode-resources-assets-js-rawnode-reactive-full-code.txt, rawnode-resources-assets-js-rawnode-ws-client-full-code.txt, etc). Is possible to implement production grade and enterprise live commands: so that we create lives, live views, live layouts such live sdspa layout, live components, forms, etc (specific lives/live types, collaborations, etc, with variables, etc), etc. . Our live module can also handle markdown, nested componenet, life cycles, events, props, and much much more. 

Note that our live module (rawnode-live) is not just a module: it very significant and very uniqure in the entire Rawnode.  It is one of the very important module: backend end (server side) and frontend (client side).  For some reason I am having some gut feelings this will be one the most important of all the studios, but I could be wrong?


 Please be as creative as your wish. Is it possible? If yes: it is even worth it/needed? 
 Here is .env.d/41-live-sdspa.env: 
 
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

