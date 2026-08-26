'use strict';

// Back-compatible entrypoint. The implementation lives in
// SecurityHeadersMiddleware so RawNode has one security-header engine.
export { SecurityHeadersMiddleware, ContentSecurityPolicy } from './SecurityHeadersMiddleware.js';
export { ContentSecurityPolicy as default } from './SecurityHeadersMiddleware.js';


