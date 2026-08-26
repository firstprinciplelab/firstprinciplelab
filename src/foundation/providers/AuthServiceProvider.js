'use strict';

// Foundation compatibility entrypoint. The canonical implementation lives in
// the auth module so standalone and framework imports cannot drift again.
export {
  AuthServiceProvider,
  AuthServiceProvider as default,
  AuthDoctorCommand,
  AuthIndexCommand,
  AuthMetricsCommand,
} from '#auth';
