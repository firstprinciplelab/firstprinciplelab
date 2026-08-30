

'use strict';

export class OnboardingApplicationService {
  constructor(options = {}) { Object.assign(this, options); }

  async dashboard(actor) {
    const [invitations, assignments, memberships] = await Promise.all([
      this.repository.listInvitations({ organizationId: actor.organizationId }),
      this.repository.listAssignments({ organizationId: actor.organizationId }),
      this.identity?.repository?.listMemberships?.({ organizationId: actor.organizationId }) || [],
    ]);
    return { actor, invitations, assignments, memberships };
  }

  async factors(actor) {
    const [passkeys, mfa, passkeyHealth, mfaHealth] = await Promise.all([
      this.passkeys.list({ actor }),
      this.mfa.list({ actor }),
      this.passkeys.health(),
      this.mfa.health(),
    ]);
    return { actor, passkeys, mfa, health: { passkeys: passkeyHealth, mfa: mfaHealth } };
  }
}

export default OnboardingApplicationService;
