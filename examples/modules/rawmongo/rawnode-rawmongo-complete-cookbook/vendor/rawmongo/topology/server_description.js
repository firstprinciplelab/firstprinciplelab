'use strict';

/** Compatibility aliases for the canonical immutable topology descriptions. */
import { ServerDescription } from './descriptions.js';

export { ServerDescription, serverTypeFromHello } from './descriptions.js';

export function unknownServerDescription(address, error = null) {
  return new ServerDescription(address, null, { error });
}
