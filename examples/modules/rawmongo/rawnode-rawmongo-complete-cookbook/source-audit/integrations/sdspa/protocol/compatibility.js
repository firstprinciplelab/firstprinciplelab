'use strict';

// Bounded v2 compatibility surface. All implementation delegates to the
// canonical protocol classes/functions, so old imports cannot drift.
export {
  SDSPA_VERSION,
  SDSPA_HEADER,
  SDSPA_HEAD_TEMPLATE_ID,
  SDSPA_HEAD_TEMPLATE_ATTR,
  appendSdspaVary,
  appendVary,
  buildSdspaManifest,
  encodeSdspaManifest,
  extractDocument,
  extractHtmlInner,
  extractHtmlOpeningTag,
  getResponseHeader,
  injectInitialSdspaDocument,
  normalizeStringArray,
  normalizeViewName,
  nowMs,
  parseHtmlAttributes,
  resolveMaybe,
  sendSdspaResponse,
  setHeader,
  setSdspaHeaders,
  toSdspaJson,
  toSdspaPayload,
} from './SdspaResponse.js';
export {
  SdspaRequest,
  detectSdspaRequest,
  getQueryValue,
  getRequestHeader,
  isSdspaRequest,
  truthy,
} from './SdspaRequest.js';
export {
  SDSPA_HEADERS as SDSPA_HEADER_V3,
  SDSPA_INITIAL_PAGE_ID,
  SDSPA_MANIFEST_ID,
  SDSPA_PAYLOAD_ID,
  SDSPA_QUERY_KEYS,
  SDSPA_REQUEST_HEADERS,
  SDSPA_VARY_HEADERS,
} from '../core/constants.js';
