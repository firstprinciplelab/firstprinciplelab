'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param, query, path } from '#app/Onboarding/Http/onboardingRequest.js';

export default class InvitationAcceptanceController extends Controller {
  async show(req){try{const runtime=await getOnboardingRuntime();const token=param(req,'token');const record=await runtime.invitations.inspect(token);return this.viewResult('auth.invitations.show',{title:'Institutional invitation — First Principle Lab',token,invitation:record.invitation,error:null});}catch(error){return this.viewResult('auth.invitations.invalid',{title:'Invitation unavailable — First Principle Lab',error:error.message},{status:error.status||410});}}
  async accept(req){const runtime=await getOnboardingRuntime();const input=await requestInput(req);try{const result=await runtime.invitations.accept(param(req,'token'),input);return this.viewResult('auth.invitations.accepted',{title:'Invitation accepted — First Principle Lab',result});}catch(error){return this.viewResult('auth.invitations.show',{title:'Institutional invitation — First Principle Lab',token:param(req,'token'),invitation:null,error:error.message},{status:error.status||422});}}
}
