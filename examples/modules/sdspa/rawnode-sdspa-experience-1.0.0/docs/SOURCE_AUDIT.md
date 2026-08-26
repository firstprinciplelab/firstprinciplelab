# Source Audit

## Canonical sources used

The overlay was built against the extracted latest uploaded sources under the following canonical paths:

```text
src/sdspa/index.js
src/sdspa/server/SdspaManager.js
src/sdspa/integrations/SdspaServiceProvider.js
src/sdspa/core/SdspaConfiguration.js
src/sdspa/compatibility/CompatibilityProfile.js
src/routes/http/Router.js
src/routes/http/Response.js
src/routes/http/routing/RouteRegistrar.js
resources/assets/js/sdspa/index.js
resources/assets/js/sdspa/client/SdspaClient.js
config/sdspa.js
```

The source audit traced imports, provider bindings, route integration, response integration, browser entrypoints, protocol constants, compatibility re-exports, Studio contracts, and test imports.

## Classification

| Surface | Classification | Decision |
|---|---|---|
| `src/sdspa/` | Canonical server implementation | Modified only through direct, checksum-guarded payloads. |
| `resources/assets/js/sdspa/` | Canonical browser implementation | Extended with passive navigation-experience behavior. |
| `resources/assets/js/rawnode-sdspa.js` | Compatibility/browser bootstrap | Preserved; it continues delegating to the canonical ESM graph. |
| `src/foundation/providers/SdspaServiceProvider.js` | Compatibility re-export | Preserved; no second provider implementation. |
| `src/routes/http/Router.js` | Framework integration | Additive fluent methods and group semantics. |
| `src/routes/http/Response.js` | Framework integration | Effective descriptor compiled before View/docs rendering. |
| `src/sdspa/protocol/compatibility.js` | Protocol-v2 compatibility | Preserved. |
| `src/sdspa/studio/contracts/*` | Studio compatibility surface | Application/page/layout definitions now delegate to canonical runtime contracts. |
| Reactive SPA code | Legacy/adjacent navigation capability | Not promoted; SDSPA remains the navigation owner. |
| Live SPA interception | Adapter/compatibility behavior | Live remains component owner and delegates broad navigation to SDSPA in SDSPA mode. |

## Invariants maintained

```text
one SdspaManager
one SdspaClient
one page descriptor pipeline
one layout descriptor pipeline
one route table
one browser history owner
one page asset owner
one page-module lifecycle owner
```

## Original-source checksum authority

`OVERLAY.json` records the SHA-256 of each authoritative update source and the SHA-256 of its installation payload. Installation refuses source drift unless `--force` is used deliberately.
