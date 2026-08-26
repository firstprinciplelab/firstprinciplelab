'use strict';

import { HasRoles } from './HasRoles.js';
import { HasPermissions } from './HasPermissions.js';

export const Authorizable = (Base) => class Authorizable extends HasPermissions(HasRoles(Base)) {
  can(ability, subject = null, options = {}) { return this.constructor.access().can(this, ability, subject, options); }
  cannot(ability, subject = null, options = {}) { return this.constructor.access().cannot(this, ability, subject, options); }
  authorize(ability, subject = null, options = {}) { return this.constructor.access().authorize(this, ability, subject, options); }
};

export default Authorizable;
