'use strict';

import { OfflineOperationQueue } from '#editor-client';

export function createOfflineQueue(documentId) {
  return new OfflineOperationQueue({
    storage: window.localStorage,
    storageKey: `rawnode:editor:offline:${documentId}`,
    maxOperations: 1_000,
    maxBytes: 2 * 1024 * 1024,
    overflow: 'reject',
    persist: true,
  });
}
