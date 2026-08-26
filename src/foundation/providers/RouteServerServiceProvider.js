'use strict';

// src/foundation/providers/RouteServerServiceProvider.js
//
// Compatibility implementation used by RouteServiceProvider.js.
//
// Do not register this class separately when RouteServiceProvider is already in
// the provider graph. Both import paths resolve to this same constructor.
// Lifecycle metadata is inherited from the reusable protocol provider.

import ProtocolRouteServiceProvider, {
  ProtocolRouteProviderError,
} from '#routes/providers/ProtocolRouteServiceProvider.js';

export class RouteServerServiceProvider
  extends ProtocolRouteServiceProvider {
  static providerId =
    ProtocolRouteServiceProvider.providerId;

  static version =
    ProtocolRouteServiceProvider.version;

  static dependencies =
    ProtocolRouteServiceProvider.dependencies;

  static optionalDependsOn =
    ProtocolRouteServiceProvider.optionalDependsOn;

  static after =
    ProtocolRouteServiceProvider.after;

  static before =
    ProtocolRouteServiceProvider.before;

  static priority =
    ProtocolRouteServiceProvider.priority;

  static provides =
    ProtocolRouteServiceProvider.provides;

  static capabilities =
    ProtocolRouteServiceProvider.capabilities;
}

export {
  ProtocolRouteProviderError,
  ProtocolRouteProviderError as RouteServerProviderError,
};

export default RouteServerServiceProvider;
