'use strict';

import { PipelineResolver } from '#support/pipeline/PipelineResolver.js';
import { MiddlewareResolutionError } from './errors/RouteError.js';

/**
 * Route-compatible adapter over the canonical RawNode Support resolver.
 * Public constructor, alias(), prepare(), and resolve() contracts are preserved.
 */
export class MiddlewareResolver extends PipelineResolver {
  constructor(options = {}) {
    super({
      ...options,
      errorFactory(kind, message, details = {}) {
        return new MiddlewareResolutionError(message, {
          cause: details.cause,
          protocol: details.protocol,
          route: details.route?.nameOrSignature,
          details: {
            middleware: details.name || details.descriptor?.display || null,
            maxDepth: details.maxDepth,
          },
        });
      },
    });
  }
}

export default MiddlewareResolver;
