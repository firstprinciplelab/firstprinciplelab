'use strict';

// Compatibility entrypoint. The canonical implementation lives in the auth
// module so standalone and framework provider imports cannot drift.
export {
  AuthServiceProvider,
  AuthServiceProvider as default,
  AuthDoctorCommand,
  AuthIndexCommand,
  AuthMetricsCommand,
} from './integrations/AuthServiceProvider.js';
