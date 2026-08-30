
'use strict';

import { OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';

export class IdentityProvisioningBridge {
  constructor(options = {}) {
    this.identity = options.identity || null;
  }

  async provision(input = {}) {
    const method = this.identity?.provisionInvitedMember || this.identity?.acceptInvitation;
    if (typeof method !== 'function') {
      throw new OnboardingPersistenceError(
        'Institutional invited-member provisioning is unavailable. The identity service must expose provisionInvitedMember().',
      );
    }
    return await method.call(this.identity, input);
  }
}

export default IdentityProvisioningBridge;
