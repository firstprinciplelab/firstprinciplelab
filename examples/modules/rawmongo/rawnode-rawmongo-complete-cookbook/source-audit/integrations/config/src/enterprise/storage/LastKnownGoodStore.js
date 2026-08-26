'use strict';

// Compatibility subpath: the persistence implementation is canonical.
export {
  LastKnownGoodStore,
  LastKnownGoodStore as default,
  atomicWrite,
  stableStringify,
} from '../persistence/LastKnownGoodStore.js';
