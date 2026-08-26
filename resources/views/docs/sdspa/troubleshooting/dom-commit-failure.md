---
title: RawNode SDSPA Troubleshooting — DOM Commit Failed
description: Diagnose transaction commit and rollback.
docPath: sdspa/troubleshooting/dom-commit-failure
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, dom commit failed
---

# DOM Commit Failed

**Symptom:** Navigation fails in the committing phase.

## Likely cause

Incoming HTML, targets, regions, or layout mode cannot be committed safely.

## Diagnosis

1. Inspect parsed page HTML and target selectors.
2. Check for duplicate IDs or malformed document fragments.
3. Review region modes.
4. Confirm rollback restores the prior page.

## Safe repair

- Correct the authoritative server/page/layout contract rather than patching one browser click path.
- Keep security validation enabled; widen an allowlist only for a verified resource.
- Clear stale server View state and browser page cache after structural changes.
- Repeat the direct-request and intercepted-navigation acceptance tests.

## Evidence to collect

```js
console.log(RawNode.sdspa.status());
console.log(RawNode.sdspa.trace());
```

## Related documentation

- [Navigation Cancelled](/docs/1.x/sdspa/troubleshooting/navigation-cancelled)
- [Navigation Superseded](/docs/1.x/sdspa/troubleshooting/navigation-superseded)
- [Page Remained aria-busy](/docs/1.x/sdspa/troubleshooting/aria-busy)
- [Multiple Navigation Owners](/docs/1.x/sdspa/troubleshooting/navigation-ownership)
