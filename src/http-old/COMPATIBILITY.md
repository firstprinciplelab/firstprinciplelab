# Compatibility Contract

## Preserved public behavior

The enterprise implementation preserves the original callable default export and its static helpers:

- `rawnodeHttp()` and `createApp()`
- `rawnodeHttp.Router`
- `json`, `urlencoded`, `text`, `raw`, `static`, `compress`, and MIME helpers
- Connect-style `(req, res, next)` middleware
- four-argument error middleware
- route registration methods and chainability
- registration-order dispatch across middleware and routes
- parameter callbacks
- `next('route')` and `next('router')`
- HEAD fallback, ALL routes, and wildcard parameter `0`
- mounted router URL, base URL, parameter, and parsed-URL restoration
- native server return value from `app.listen()`
- existing request and response methods

## Additive behavior profiles

`compat` and alias `v1` preserve historical method mismatch and instrumentation defaults. Safer method handling, request context, secure headers, route freezing, metrics, and event-loop monitoring are profile-selected or explicit.

Explicit application settings are retained when changing profiles. Enterprise configuration is represented by an immutable snapshot and can be replaced through profile selection rather than mutated in place.

## Deep imports

Documented package subpaths are covered by the export map and first-party declarations. Internal, undocumented file paths are not a stable API.

## Semantic changes

Malformed continuation paths that previously produced undefined-function or re-entrancy failures are corrected. These are treated as defect repairs, not intended compatibility behavior. Unsafe static traversal, incorrect compression quality handling, malformed body classification, and uncaught stream errors are likewise corrected.
