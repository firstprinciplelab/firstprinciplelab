---
title: RawNode SDSPA API Reference — Error Classes and Codes
description: Server and browser error reference.
docPath: sdspa/api/errors
docsSection: sdspa-api
tocDepth: 4
group: configuration-protocol
keywords: api, error classes and codes
---

# Error Classes and Codes

This reference documents the current source contract for **Error Classes and Codes**.

## Server errors
| Class | Default code/status |
| --- | --- |
| `SdspaError` | `SDSPA_ERROR` / 500 |
| `SdspaConfigurationError` | `SDSPA_CONFIGURATION_ERROR` / 500 |
| `SdspaProtocolError` | `SDSPA_PROTOCOL_ERROR` / 422 |
| `SdspaRenderError` | `SDSPA_RENDER_ERROR` / 500 |
| `SdspaSecurityError` | `SDSPA_SECURITY_ERROR` / 403 |
| `SdspaLifecycleError` | `SDSPA_LIFECYCLE_ERROR` / 500 |

## Browser errors
| Class | Default phase |
| --- | --- |
| `SdspaClientError` | caller supplied |
| `SdspaProtocolError` | validated |
| `SdspaAssetError` | preparing |
| `SdspaLifecycleError` | activating |
| `SdspaNavigationCancelled` | recoverable cancellation |

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Navigation States](/docs/1.x/sdspa/api/navigation-states)
- [Lifecycle Events](/docs/1.x/sdspa/api/lifecycle-events)
- [Browser Runtime API](/docs/1.x/sdspa/api/browser-runtime)
- [Studio Commands](/docs/1.x/sdspa/api/studio-commands)
