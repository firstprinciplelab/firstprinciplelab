'use strict';

import { PipelineExecutor } from '#support/pipeline/PipelineExecutor.js';
import {
  MiddlewareExecutionError,
  RouteAbortedError,
  RouteTimeoutError,
} from './errors/RouteError.js';

/** Route error adapter over the canonical protocol-neutral Support executor. */
export class MiddlewarePipeline extends PipelineExecutor {
  constructor(options = {}) {
    super({
      ...options,
      propagateAbortReason: false,
      errorFactory(kind, message, details = {}) {
        const common = {
          cause: details.cause,
          protocol: details.context?.protocol || details.protocol,
          route: details.route?.nameOrSignature || details.context?.route?.nameOrSignature,
          details: {
            middleware: details.descriptor?.display || null,
            position: details.position,
          },
        };
        if (kind === 'timeout') return new RouteTimeoutError(message, common);
        if (kind === 'aborted') return new RouteAbortedError(message, common);
        return new MiddlewareExecutionError(message, common);
      },
      isStructuredError,
    });
  }

  compile(descriptors, destination, options = {}) {
    return super.compile(descriptors, destination, {
      ...options,
      preserveInput: options.preserveInput !== false,
    });
  }
}

function isStructuredError(error) {
  if (!error || typeof error !== 'object') return false;
  const status = Number(error.status ?? error.statusCode);
  return (typeof error.code === 'string' && error.code.trim() !== '')
    || (Number.isInteger(status) && status >= 400 && status <= 599)
    || error.expose === true
    || error.retryable === true;
}

export default MiddlewarePipeline;
