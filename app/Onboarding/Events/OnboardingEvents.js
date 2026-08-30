'use strict';
export const ONBOARDING_EVENTS=Object.freeze({
  INVITATION_CREATED:'OnboardingInvitationCreated', INVITATION_DELIVERED:'OnboardingInvitationDelivered', INVITATION_ACCEPTED:'OnboardingInvitationAccepted', INVITATION_REVOKED:'OnboardingInvitationRevoked',
  REVIEWER_ASSIGNED:'OnboardingReviewerAssigned', REVIEWER_REVOKED:'OnboardingReviewerAssignmentRevoked', CONFLICT_DECLARED:'OnboardingConflictDeclared',
  STEP_UP_VERIFIED:'OnboardingStepUpVerified', MEMBER_OFFBOARDED:'OnboardingMemberOffboarded',
});
export default ONBOARDING_EVENTS;
