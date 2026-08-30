'use strict';
export class OnboardingApplicationService {
  constructor(options={}){Object.assign(this,options);}
  async dashboard(actor){const [invitations,assignments]=await Promise.all([this.repository.listInvitations({organizationId:actor.organizationId}),this.repository.listAssignments({organizationId:actor.organizationId})]);return {actor,invitations,assignments};}
  async factors(actor){const passkeys=await this.passkeys.api()?.list?.({userId:actor.id})||[];const mfa=await this.mfa.api()?.list?.({userId:actor.id})||[];return {actor,passkeys,mfa};}
}
export default OnboardingApplicationService;
