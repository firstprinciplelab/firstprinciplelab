'use strict';

import {
  EditorAuthenticationError,
  EditorAuthorizationError,
  EditorConflictError,
  EditorError,
  EditorInputError,
  EditorNotFoundError,
  EditorOperationInProgressError,
  EditorPayloadTooLargeError,
  EditorRateLimitError,
  EditorUnavailableError,
  EditorUnsupportedMediaError,
  EditorValidationError,
} from 'rawnode/editor';

const errors = [
  new EditorError('Internal'),
  new EditorInputError('Input'),
  new EditorAuthenticationError('Auth'),
  new EditorAuthorizationError('Forbidden'),
  new EditorNotFoundError('Missing'),
  new EditorConflictError('Conflict'),
  new EditorOperationInProgressError('In progress'),
  new EditorPayloadTooLargeError('Too large'),
  new EditorUnsupportedMediaError('Unsupported'),
  new EditorValidationError('Invalid'),
  new EditorRateLimitError('Limited'),
  new EditorUnavailableError('Unavailable'),
];
process.stdout.write(`${JSON.stringify(errors.map((error) => ({
  class: error.name,
  code: error.code,
  status: error.statusCode,
  retryable: error.retryable,
  development: error.toJSON({ exposeInternal: true, includeDetails: true }),
  production: error.toJSON(),
})), null, 2)}\n`);
