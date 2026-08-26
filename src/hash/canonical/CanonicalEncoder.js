'use strict';

// Permanent compatibility path. The canonical implementation lives in enc/ so
// all facades share one encoder and one version registry.
export {
  CanonicalEncoder,
  focusedV1 as stableStringifyHashV1,
  coreV1 as stableStringifyCoreV1,
  appV1 as stableStringifyAppV1,
  canonicalV2 as stableStringifyV2,
} from '../enc/CanonicalEncoder.js';
export { CanonicalEncoder as default } from '../enc/CanonicalEncoder.js';
