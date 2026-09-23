# File Storage Reconciliation Runbook

## Fault classes

```text
missingStored       Metadata references promoted bytes that storage cannot find
missingQuarantine   Metadata references quarantine bytes that storage cannot find
sizeMismatches      Metadata byte length differs from storage
orphanStored        Stored bytes have no version reference
orphanQuarantine    Quarantine bytes have no version reference
duplicateStored     Multiple versions reference one stored key
duplicateQuarantine Multiple versions reference one quarantine key
```

Missing promoted bytes, size mismatches, and duplicate stored keys are critical. Orphan bytes are
not deleted automatically because they may represent interrupted persistence or recovery work.

## Procedure

```bash
node scripts/file-storage-reconcile.mjs
```

Review the fingerprint and every critical issue. To remove only stale orphan quarantine candidates:

```bash
node scripts/file-quarantine-maintain.mjs \
  --apply \
  --reason "Approved cleanup after metadata and backup review completed successfully."
```

The service recalculates the inventory and refuses cleanup when the fingerprint changed.
