'use strict';

const bool = (name, fallback) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};
const int = (name, fallback) => Number.isSafeInteger(Number(process.env[name])) ? Number(process.env[name]) : fallback;

export default Object.freeze({
  protocol: 3,
  studio: {
    enabled: bool('EDITOR_STUDIO_ENABLED', true),
    path: process.env.EDITOR_STUDIO_PATH || '/workspaces/:workspaceId/docs/:documentId/edit',
    view: 'docs.studio',
    assetBase: '/assets/js/editor',
    middleware: ['web', 'auth', 'tenant'],
  },
  realtime: {
    enabled: bool('EDITOR_REALTIME_ENABLED', true),
    namespace: '/editor',
    ackTimeout: int('EDITOR_ACK_TIMEOUT', 10_000),
    maxPending: int('EDITOR_MAX_PENDING', 256),
  },
  collaboration: {
    presenceTtl: int('EDITOR_PRESENCE_TTL', 45_000),
    comments: bool('EDITOR_COMMENTS_ENABLED', true),
  },
  workflow: { enabled: true, initialState: 'draft' },
  documents: {
    maxBytes: int('EDITOR_MAX_DOCUMENT_BYTES', 5_000_000),
    maxBlocks: int('EDITOR_MAX_BLOCKS', 100_000),
    maxDepth: int('EDITOR_MAX_DEPTH', 64),
  },
  autosave: int('EDITOR_AUTOSAVE_MS', 1_500),
  security: {
    allowRawHtml: false,
    allowDataImages: false,
    allowedUrlProtocols: ['http:', 'https:', 'mailto:', 'tel:'],
  },
  observability: { metrics: true, events: true },
  compatibility: { nativeWebSocket: false, readProtocolVersions: [1, 2, 3] },
});
