'use strict';

// Foundation compatibility entrypoint. The dedicated SDSPA module owns the
// implementation so framework and standalone imports cannot drift.
export {
  SdspaServiceProvider,
  SdspaServiceProvider as default,
  SDSPA_PROVIDER_BINDINGS,
} from '#sdspa/integrations/SdspaServiceProvider.js';
