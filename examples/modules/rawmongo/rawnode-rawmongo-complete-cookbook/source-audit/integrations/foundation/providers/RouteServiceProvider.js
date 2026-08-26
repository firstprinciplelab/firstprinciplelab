'use strict';

// src/foundation/providers/RouteServiceProvider.js

// Public Foundation entry point for application routing.
//
// This module intentionally exports the exact RouteServerServiceProvider
// constructor. Application registers only RouteServiceProvider, so there is one
// lifecycle participant—not two providers. The server-named file is retained as
// a compatibility path while RawNode transitions back to the canonical
// RouteServiceProvider name.

export {
  RouteServerServiceProvider as RouteServiceProvider,
  RouteServerProviderError,
  ProtocolRouteProviderError,
} from './RouteServerServiceProvider.js';

export { RouteServerServiceProvider as default } from './RouteServerServiceProvider.js';
