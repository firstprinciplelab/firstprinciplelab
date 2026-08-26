'use strict';
export default Object.freeze({
  enabled: true,
  strict: true,
  paths: Object.freeze({
    definitions: Object.freeze({
      application: 'app/Sdspa/Applications', page: 'app/Sdspa/Pages',
      layout: 'app/Sdspa/Layouts', region: 'app/Sdspa/Regions',
      module: 'app/Sdspa/Modules', asset: 'app/Sdspa/Assets',
      form: 'app/Sdspa/Forms', integration: 'app/Sdspa/Integrations',
    }),
    stories: 'resources/sdspa/stories',
    views: 'resources/views/sdspa',
    importmap: 'config/importmap.js',
    manifest: 'storage/framework/sdspa/manifests/sdspa-manifest.json',
    previews: 'storage/framework/sdspa/previews',
    snapshots: 'storage/framework/sdspa/snapshots',
  }),
  manifest: Object.freeze({ required: false, verifyOnBoot: false }),
  security: Object.freeze({ sameOrigin: true, rejectInlineScripts: true, allowedModulePrefixes: ['#', '/assets/js/'], allowedOrigins: [] }),
  limits: Object.freeze({ definitions: 20_000, stories: 20_000, pages: 20_000, assets: 20_000, previewHtmlBytes: 4 * 1024 * 1024 }),
  localServer: Object.freeze({ host: '127.0.0.1', port: 0, requireToken: true, readOnly: true }),
});
