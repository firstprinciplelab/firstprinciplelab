
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootFirstPrincipleLabOnboarding from './institutional-onboarding.js';
import onboardingConfig from '../config/institutional-onboarding.js';

export default async function createMultiActorCommissioningContext() {
  const context = await loadInstitutionalContext();
  const onboarding = await bootFirstPrincipleLabOnboarding({ ...context, config: onboardingConfig });
  return Object.freeze({
    ...context,
    institutional: context.institutional || null,
    onboarding,
    acceptanceState: new Map(),
  });
}
