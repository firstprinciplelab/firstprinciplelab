'use strict';
export class OnboardingError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'ONBOARDING_ERROR';
    this.status = Number(options.status) || 500;
    this.retryable = options.retryable === true;
    this.details = options.details || null;
  }
}
export class InvitationValidationError extends OnboardingError { constructor(message, options={}) { super(message,{...options,code:options.code||'INVITATION_INVALID',status:422}); } }
export class InvitationNotFoundError extends OnboardingError { constructor(message='Invitation not found.', options={}) { super(message,{...options,code:'INVITATION_NOT_FOUND',status:404}); } }
export class InvitationExpiredError extends OnboardingError { constructor(message='Invitation has expired.', options={}) { super(message,{...options,code:'INVITATION_EXPIRED',status:410}); } }
export class InvitationConsumedError extends OnboardingError { constructor(message='Invitation has already been used.', options={}) { super(message,{...options,code:'INVITATION_CONSUMED',status:409}); } }
export class OnboardingAuthenticationError extends OnboardingError { constructor(message='Authentication is required.', options={}) { super(message,{...options,code:'ONBOARDING_AUTH_REQUIRED',status:401}); } }
export class OnboardingAuthorizationError extends OnboardingError { constructor(message='This action is not authorized.', options={}) { super(message,{...options,code:'ONBOARDING_FORBIDDEN',status:403}); } }
export class OnboardingConflictError extends OnboardingError { constructor(message='The record changed before the operation completed.', options={}) { super(message,{...options,code:'ONBOARDING_CONFLICT',status:409}); } }
export class StepUpRequiredError extends OnboardingError { constructor(message='Step-up authentication is required.', options={}) { super(message,{...options,code:'STEP_UP_REQUIRED',status:428}); } }
export class BlockingConflictError extends OnboardingError { constructor(message='A conflict-of-interest declaration blocks this review.', options={}) { super(message,{...options,code:'REVIEW_CONFLICT_BLOCKS',status:409}); } }
export class OnboardingPersistenceError extends OnboardingError { constructor(message='Onboarding persistence failed.', options={}) { super(message,{...options,code:'ONBOARDING_PERSISTENCE_FAILED',status:500,retryable:true}); } }
export class OnboardingCsrfError extends OnboardingError { constructor(message='The onboarding security proof is invalid or expired.', options={}) { super(message,{...options,code:'ONBOARDING_CSRF_INVALID',status:419}); } }
