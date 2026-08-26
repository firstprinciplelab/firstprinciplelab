'use strict';

// Canonical compatibility entrypoint. The implementation lives with the Live
// module so framework and standalone imports can never drift again.
export {
  default,
  default as LiveServiceProvider,
} from '#live/src/LiveServiceProvider.js';
