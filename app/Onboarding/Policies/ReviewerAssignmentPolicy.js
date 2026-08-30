'use strict';
import { OnboardingAuthorizationError, OnboardingConflictError } from '../Errors/OnboardingErrors.js';
export class ReviewerAssignmentPolicy {
  validate(input={}) {
    const membership = input.membership;
    if (!membership || String(membership.status||'').toUpperCase() !== 'ACTIVE') throw new OnboardingAuthorizationError('Reviewer requires an active organization membership.');
    if (String(membership.organizationId || membership.organization_id) !== String(input.organizationId)) throw new OnboardingAuthorizationError('Reviewer belongs to a different organization.');
    const roles = new Set(membership.roles || []);
    if (!roles.has(input.reviewRole) && !roles.has('reviewer') && !roles.has('institution.owner')) throw new OnboardingAuthorizationError('Reviewer does not hold the required review role.');
    if (input.subjectRevision !== input.currentSubjectRevision) throw new OnboardingConflictError('Reviewer assignment revision is stale.');
    return true;
  }
}
export default ReviewerAssignmentPolicy;
