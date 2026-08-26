'use strict';

// Backward-compatible subpath. The canonical profile registry lives in
// ../compatibility so every RawNode Config surface resolves identical policy.
export {
  COMPATIBILITY_PROFILES,
  resolveCompatibilityProfile,
  resolveCompatibilityProfile as default,
} from '../compatibility/CompatibilityProfile.js';
