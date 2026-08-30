
'use strict';

import OnboardingEnvironmentCheck from './Checks/OnboardingEnvironmentCheck.js';
import OnboardingPersistenceCheck from './Checks/OnboardingPersistenceCheck.js';
import IdentityProvisioningCheck from './Checks/IdentityProvisioningCheck.js';
import FactorReadinessCheck from './Checks/FactorReadinessCheck.js';
import StepUpBindingCheck from './Checks/StepUpBindingCheck.js';
import ReviewerGovernanceCheck from './Checks/ReviewerGovernanceCheck.js';
import CrossOrganizationIsolationCheck from './Checks/CrossOrganizationIsolationCheck.js';
import OffboardingReadinessCheck from './Checks/OffboardingReadinessCheck.js';

export function multiActorAcceptanceChecks() {
  return [
    new OnboardingEnvironmentCheck(),
    new OnboardingPersistenceCheck(),
    new IdentityProvisioningCheck(),
    new FactorReadinessCheck(),
    new StepUpBindingCheck(),
    new ReviewerGovernanceCheck(),
    new CrossOrganizationIsolationCheck(),
    new OffboardingReadinessCheck(),
  ];
}

export default multiActorAcceptanceChecks;
