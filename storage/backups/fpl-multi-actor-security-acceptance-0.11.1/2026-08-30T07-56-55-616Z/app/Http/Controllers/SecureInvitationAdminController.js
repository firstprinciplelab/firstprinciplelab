'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param, query, path } from '#app/Onboarding/Http/onboardingRequest.js';

export default class SecureInvitationAdminController extends Controller {
  async guard(req,permission='identity.invitations.manage'){const institutional=await getInstitutionalRuntime({request:req});const actor=await institutional.identity.resolveActor(req);await institutional.identity.authorize(actor,'workspace.access');await institutional.identity.authorize(actor,permission);return {institutional,actor,onboarding:await getOnboardingRuntime()};}
  async index(req){const {actor,onboarding}=await this.guard(req);const model=await onboarding.application.dashboard(actor);return this.viewResult('workspace.governance.invitations.index',{title:'Institutional invitations — First Principle Lab',...model});}
  async create(req){const {actor,onboarding}=await this.guard(req);const input=await requestInput(req);await onboarding.invitations.create({...input,organizationId:actor.organizationId,roles:Array.isArray(input.roles)?input.roles:String(input.roles||'').split(',')},actor);return this.redirectResult('/workspace/governance/invitations',303);}
  async revoke(req){const {actor,onboarding}=await this.guard(req);const input=await requestInput(req);await onboarding.invitations.revoke(param(req,'invitation'),actor,input.reason);return this.redirectResult('/workspace/governance/invitations',303);}
}
