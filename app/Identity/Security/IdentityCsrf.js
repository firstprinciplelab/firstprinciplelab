'use strict';

import { randomBytes } from 'node:crypto';
import { constantTimeEqual } from '../Support/canonical.js';
import { IdentityValidationError } from '../Errors/IdentityErrors.js';

const KEY = 'fpl.identity.csrf';

export default class IdentityCsrf {
  constructor({ session }) { this.session = session; }
  async issue(req) {
    const token = randomBytes(32).toString('base64url');
    await this.session.set(req, KEY, token);
    return token;
  }
  async verify(req, supplied) {
    const expected = await this.session.get(req, KEY);
    await this.session.remove(req, KEY);
    if (!expected || !supplied || !constantTimeEqual(expected, supplied)) throw new IdentityValidationError('The security token is invalid or expired.');
    return true;
  }
}
