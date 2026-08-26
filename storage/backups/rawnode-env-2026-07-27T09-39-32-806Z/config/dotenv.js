'use strict';

//config/dotenv.js

const environment = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const production = environment === 'production' || environment === 'prod';

export default Object.freeze({
  layered: true,
  fragments: true,
  fragmentDirectory: '.env.d',
  environmentDirectory: '.env.environments',
  secretFile: '.env.secrets.local',
  envFile: `.env.environments/${environment}.env`,
  envLocalFile: `.env.${environment}.local`,
  localFile: '.env.local',

  duplicatePolicy: production ? 'error' : 'warn',
  missingFilePolicy: 'ignore',
  processEnvPrecedence: true,
  enforceRoot: true,
  rollbackOnFailure: true,
  cascade: true,
  eagerLoad: true,

  watch: !production,
  debounceMs: 100,
  failFast: production,
  enforcePolicy: production,
  maskSensitive: true,
});