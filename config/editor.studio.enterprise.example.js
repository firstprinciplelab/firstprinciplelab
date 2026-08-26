'use strict';

/**
 * Copy selected values into config/editor-studio.js or supply them through the
 * environment. This file is a reference and is intentionally not auto-loaded.
 */
export default Object.freeze({
  enabled: true,
  strict: true,
  failFast: true,
  paths: Object.freeze({
    definitions: 'app/Editors/Definitions',
    stories: 'resources/editor/stories',
    views: 'resources/views/editor',
    clients: 'resources/assets/js/editor/app',
    manifest: 'storage/framework/editor/manifests/editor-manifest.json',
    previews: 'storage/framework/editor/previews',
    publications: 'storage/framework/editor/publications',
    comments: 'storage/framework/editor/comments',
    snapshots: 'tests/Editor/__snapshots__',
  }),
  manifest: Object.freeze({ enabled: true, required: true, verifyOnBoot: true, buildOnBoot: false, includeStories: true, strictClient: true }),
  schema: Object.freeze({ parityRequired: true, requireExplicitRenderers: true, driftPolicy: 'error' }),
  publications: Object.freeze({ enabled: true, immutable: true, requireDurable: true, integrity: true, collection: 'editor_publications' }),
  comments: Object.freeze({ enabled: true, requireDurable: true, collection: 'editor_comments', maxBytes: 65536 }),
  cli: Object.freeze({ mutations: false, publish: false, requireReason: true, allowedOperations: [], allowedDefinitions: [] }),
});
