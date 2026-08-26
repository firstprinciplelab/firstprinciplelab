# Real-Browser Validation

## Harness

```bash
node tools/browser-validation.mjs
```

The harness uses primitive Node.js HTTP plus Chromium DevTools Protocol over the built-in WebSocket client. It has no external dependency.

## Intended checks

```text
direct first load
canonical singleton boot
same-shell navigation
fetch rather than document navigation
no beforeunload
required stylesheet readiness
page module mount/unmount
focus restoration
back/forward
dirty-form guard
duplicate-click/navigation suppression
offline state
error recovery
no hard fallback
no duplicate page modules
```

## Current execution result

Chromium was found in the artifact environment, but the browser is centrally managed with:

```json
{
  "URLBlocklist": ["*"]
}
```

That policy prevents every HTTP navigation, including loopback. The harness detects the policy and reports the run as **skipped**, not passed or failed.

## Run on an unrestricted machine

Requirements:

```text
Chromium or Chrome with remote debugging
no URLBlocklist that rejects the local test origin
Node.js with built-in fetch and WebSocket
```

A successful run prints JSON with `ok: true` and one result per browser check.
