'use strict';
import { normalizeEmail, uniqueStrings } from '../Support/canonical.js';
import { InvitationValidationError } from '../Errors/OnboardingErrors.js';
export class InvitationPolicy {
  constructor(options={}) { this.allowedRoles = new Set(options.allowedRoles || []); this.maxRoles = Math.max(1, Number(options.maxRoles)||12); }
  validate(input={}) {
    const email = normalizeEmail(input.email); const roles = uniqueStrings(input.roles, this.maxRoles);
    if (!roles.length) throw new InvitationValidationError('At least one approved institutional role is required.');
    const denied = roles.filter((role)=>this.allowedRoles.size && !this.allowedRoles.has(role));
    if (denied.length) throw new InvitationValidationError('Invitation contains unapproved roles.', { details:{ denied } });
    return Object.freeze({ email, roles });
  }
}
export default InvitationPolicy;
