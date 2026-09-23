'use strict';

export const FILE_EVENTS = Object.freeze({
  INTENT_CREATED: 'file:intent-created',
  CONTENT_RECEIVED: 'file:content-received',
  PROCESS_VERSION: 'file:process-version',
  VERSION_PROCESSED: 'file:version-processed',
  INTERNAL_REVIEW_REQUIRED: 'file:internal-review-required',
  CLIENT_AVAILABLE: 'file:client-available',
  CLIENT_ACKNOWLEDGED: 'file:client-acknowledged',
  DOWNLOAD_INTENT_CREATED: 'file:download-intent-created',
  DOWNLOADED: 'file:downloaded',
  REVOKED: 'file:revoked',
  RETENTION_DUE: 'file:retention-due',
  HANDOFF_REQUESTED: 'file:handoff-requested',
  HANDOFF_BUILT: 'file:handoff-built',
});

export default FILE_EVENTS;
