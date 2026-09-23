'use strict';

import { sha256, canonicalJson } from '../Support/canonical.js';

function duplicateKeys(references, keyName) {
  const byKey = new Map();
  for (const reference of references) {
    const key = reference[keyName];
    if (!key) continue;
    const list = byKey.get(key) || [];
    list.push(reference.id);
    byKey.set(key, list);
  }
  return [...byKey]
    .filter(([, ids]) => ids.length > 1)
    .map(([key, versionIds]) => ({ key, versionIds }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export class StorageInventory {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.maxItems = Math.max(1, Number(options.maxItems || 100_000));
  }

  async inspect(options = {}) {
    const maxItems = Math.max(1, Number(options.maxItems || this.maxItems));
    const references = await this.repository.listVersionStorageReferences({ limit: maxItems });
    const [storedKeys, quarantineKeys] = await Promise.all([
      this.store.listKeys('', { limit: maxItems }),
      this.store.listQuarantineKeys('', { limit: maxItems }),
    ]);
    const storedSet = new Set(storedKeys);
    const quarantineSet = new Set(quarantineKeys);
    const referencedStored = new Set(references.map((item) => item.storageKey).filter(Boolean));
    const referencedQuarantine = new Set(references.map((item) => item.quarantineKey).filter(Boolean));

    const missingStored = [];
    const missingQuarantine = [];
    const sizeMismatches = [];

    for (const reference of references) {
      if (reference.storageKey) {
        if (!storedSet.has(reference.storageKey)) missingStored.push(reference);
        else if (reference.bytes != null) {
          const information = await this.store.stat(reference.storageKey).catch(() => null);
          if (information && Number(information.bytes) !== Number(reference.bytes)) {
            sizeMismatches.push({
              versionId: reference.id,
              key: reference.storageKey,
              metadataBytes: Number(reference.bytes),
              storageBytes: Number(information.bytes),
            });
          }
        }
      }
      if (reference.quarantineKey && !quarantineSet.has(reference.quarantineKey)) {
        missingQuarantine.push(reference);
      }
    }

    const orphanStored = storedKeys.filter((key) => !referencedStored.has(key));
    const orphanQuarantine = [];
    for (const key of quarantineKeys) {
      if (referencedQuarantine.has(key)) continue;
      const information = await this.store.statQuarantine(key).catch(() => null);
      orphanQuarantine.push({
        key,
        bytes: information?.bytes ?? null,
        createdAt: information?.createdAt || null,
        modifiedAt: information?.modifiedAt || null,
      });
    }

    const duplicateStored = duplicateKeys(references, 'storageKey');
    const duplicateQuarantine = duplicateKeys(references, 'quarantineKey');
    const generatedAt = new Date().toISOString();
    const authority = {
      bounded: references.length >= maxItems || storedKeys.length >= maxItems || quarantineKeys.length >= maxItems,
      limit: maxItems,
      counts: {
        metadataReferences: references.length,
        storedKeys: storedKeys.length,
        quarantineKeys: quarantineKeys.length,
        missingStored: missingStored.length,
        missingQuarantine: missingQuarantine.length,
        sizeMismatches: sizeMismatches.length,
        orphanStored: orphanStored.length,
        orphanQuarantine: orphanQuarantine.length,
        duplicateStored: duplicateStored.length,
        duplicateQuarantine: duplicateQuarantine.length,
      },
      missingStored,
      missingQuarantine,
      sizeMismatches,
      orphanStored,
      orphanQuarantine,
      duplicateStored,
      duplicateQuarantine,
    };
    return Object.freeze({
      generatedAt,
      ...authority,
      fingerprint: sha256(canonicalJson(authority)),
    });
  }
}

export default StorageInventory;
