'use strict';

import { PasswordService } from './PasswordService.js';

/**
 * Compatibility class name for integrations that imported PasswordHasher.
 * All behavior is implemented by the canonical PasswordService.
 */
export class PasswordHasher extends PasswordService {}
export { PasswordService };
export default PasswordHasher;
