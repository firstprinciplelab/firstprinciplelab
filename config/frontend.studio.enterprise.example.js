'use strict';

export default Object.freeze({
  enabled: true,
  profile: 'production',
  mode: 'spa',
  basePath: '/app',
  strictImports: true,
  manifest: Object.freeze({ required: false, verifyOnBoot: false }),
  hydration: Object.freeze({ strategy: 'immediate', timeoutMs: 15_000 }),
  security: Object.freeze({ strict: true, allowUnsafeHtml: false, allowedExternalOrigins: Object.freeze([]) }),
  localServer: Object.freeze({ host: '127.0.0.1', port: 0, requireToken: true }),
});
