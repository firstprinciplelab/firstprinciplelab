# Validation Summary

```text
Installable files:           41
Authoritative updates:       16
Additive files:              25
JavaScript syntax:           236 passed
node:test:                   17 passed, 0 failed
Type declarations:           passed
Installer roundtrip:         passed
Repeated apply changes:      0
Rollback restores:           16
Rollback removals:           25
Real-browser harness:        skipped honestly
Browser skip reason:         managed URLBlocklist = ["*"]
```

Source, unit, integration, type, checksum, installer, idempotency, and rollback validation passed. Real-browser navigation must be executed on an unrestricted Chromium installation and in the target RawNode application.
