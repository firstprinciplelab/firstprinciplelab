'use strict';

// Foundation compatibility entrypoint. The implementation lives in Console so
// the framework and standalone import paths cannot drift.
export {
  ConsoleServiceProvider,
  ConsoleServiceProvider as default,
  CONSOLE_COMMAND_CATALOG,
  ENV_COMMANDS,
  LIVE_COMMANDS,
} from '#console/integrations/ConsoleServiceProvider.js';

// Preserve the historical Foundation provider-module export.
export { ConsoleManager } from '#console/foundation/ConsoleManager.js';
