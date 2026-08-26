'use strict';

// Foundation compatibility entrypoint. The implementation lives in the
// Security module so standalone and framework integrations cannot drift.
export {
  SecurityServiceProvider,
  SecurityServiceProvider as default,
  SECURITY_PROVIDER_BINDINGS,
  SECURITY_PROVIDER_COMMANDS,
} from '../../security/integrations/SecurityServiceProvider.js';
