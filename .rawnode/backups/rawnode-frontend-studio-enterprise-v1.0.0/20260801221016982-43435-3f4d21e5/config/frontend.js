'use strict';

// config/frontend.js
export default Object.freeze({
  enabled: true,
  profile: process.env.FRONTEND_PROFILE || 'production',
  basePath: process.env.FRONTEND_BASE_PATH || '/app',
  entry: '/assets/js/app/index.js',
  outlet: '#app',
  manifest: '/assets/js/app/manifest.js',
  strictImports: process.env.FRONTEND_STRICT_IMPORTS !== 'false',
  diagnostics: process.env.FRONTEND_DIAGNOSTICS === 'true',
  limits: Object.freeze({
    routes: Number(process.env.FRONTEND_MAX_ROUTES || 4096),
    components: Number(process.env.FRONTEND_MAX_COMPONENTS || 4096),
    manifestBytes: Number(process.env.FRONTEND_MAX_MANIFEST_BYTES || 1048576),
  }),
});
