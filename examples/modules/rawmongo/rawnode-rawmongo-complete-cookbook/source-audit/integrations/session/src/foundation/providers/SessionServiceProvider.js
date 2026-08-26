'use strict';

// Foundation compatibility entrypoint. The implementation lives in the session
// module so standalone and framework imports can never drift again.
export {
  SessionServiceProvider,
  SessionServiceProvider as default,
  SESSION_COMMANDS,
  SESSION_PROVIDER_BINDINGS,
} from '../../session/integrations/SessionServiceProvider.js';

// Preserved from the previous Foundation provider module.
export { SessionStoreManager } from '../../session/store-manager.js';
