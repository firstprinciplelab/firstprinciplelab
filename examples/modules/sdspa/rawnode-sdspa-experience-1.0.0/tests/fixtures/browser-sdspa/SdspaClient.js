'use strict';

// Canonical compatibility entrypoint. The implementation lives in client/ so
// there can never be two independent navigation engines.
export { SdspaClient, SdspaClient as default } from './client/SdspaClient.js';
