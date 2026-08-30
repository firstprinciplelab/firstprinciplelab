'use strict';
import Invitation from '../Contracts/Invitation.js';
import { invitationId, auditId, outboxId } from '../Support/ids.js';
import { digest, normalizeEmail } from '../Support/canonical.js';
import { InvitationNotFoundError, InvitationExpiredError, InvitationConsumedError, InvitationValidationError } from '../Errors/OnboardingErrors.js';
import { ONBOARDING_EVENTS } from '../Events/OnboardingEvents.js';

export class InvitationService {
  constructor(options={}){this.repository=options.repository;this.policy=options.policy;this.tokens=options.tokens;this.provisioning=options.provisioning;this.ttlMs=Math.max(60_000,Number(options.ttlMs)||7*86400000);this.clock=options.clock||Date;}
  async create(input={},actor={}){
    const {email,roles}=this.policy.validate(input); const now=Date.now(); const id=invitationId();
    const rawToken=this.tokens.issue({id,organizationId:input.organizationId,email,tokenVersion:1,issuedAt:now,expiresAt:now+this.ttlMs});
    const record=new Invitation({id,organizationId:input.organizationId,email,name:input.name,roles,status:'PENDING',tokenVersion:1,tokenDigest:digest(rawToken),invitedBy:actor.id,createdAt:new Date(now).toISOString(),expiresAt:new Date(now+this.ttlMs).toISOString(),version:1}).toJSON();
    await this.repository.transaction(async(repo)=>{await repo.createInvitation(record);await repo.appendAudit(audit('INVITATION_CREATED',actor,record));await repo.appendOutbox(outbox(ONBOARDING_EVENTS.INVITATION_CREATED,record));});
    return {invitation:record,token:rawToken};
  }
  async inspect(token){
    const proof=this.tokens.verify(token); const invitation=await this.repository.findInvitation(proof.id); if(!invitation)throw new InvitationNotFoundError();
    this.assertUsable(invitation,proof); return {invitation,proof};
  }
  async accept(token,input={}){
    const {invitation,proof}=await this.inspect(token); if(normalizeEmail(input.email||proof.email)!==invitation.email)throw new InvitationValidationError('Invitation email does not match.');
    const result=await this.repository.transaction(async(repo)=>{
      const current=await repo.findInvitation(invitation.id); this.assertUsable(current,proof);
      const provisioned=await this.provisioning.provision({invitationId:current.id,organizationId:current.organizationId,email:current.email,name:input.name||current.name,roles:current.roles,password:input.password});
      const updated=await repo.updateInvitation(current.id,{status:'ACCEPTED',acceptedAt:new Date().toISOString(),acceptedAccountId:provisioned.account?.id||null},current.version);
      await repo.appendAudit(audit('INVITATION_ACCEPTED',{id:provisioned.account?.id||current.email},updated));
      await repo.appendOutbox(outbox(ONBOARDING_EVENTS.INVITATION_ACCEPTED,updated));
      return {invitation:updated,...provisioned};
    });
    return result;
  }
  async revoke(id,actor={},reason=''){
    return await this.repository.transaction(async(repo)=>{const current=await repo.findInvitation(id);if(!current)throw new InvitationNotFoundError();const updated=await repo.updateInvitation(id,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor.id,revocationReason:String(reason||'').trim()},current.version);await repo.appendAudit(audit('INVITATION_REVOKED',actor,updated));await repo.appendOutbox(outbox(ONBOARDING_EVENTS.INVITATION_REVOKED,updated));return updated;});
  }
  assertUsable(invitation,proof){if(!invitation)throw new InvitationNotFoundError();if(invitation.status==='ACCEPTED')throw new InvitationConsumedError();if(invitation.status==='REVOKED')throw new InvitationValidationError('Invitation has been revoked.');if(Date.parse(invitation.expiresAt)<=Date.now())throw new InvitationExpiredError();if(Number(invitation.tokenVersion)!==Number(proof.tv)||invitation.email!==proof.email||invitation.organizationId!==proof.org)throw new InvitationValidationError('Invitation token no longer matches its record.');return true;}
}
function audit(action,actor,resource){return{id:auditId(),action,actorId:actor?.id||null,organizationId:resource.organizationId,resourceType:'invitation',resourceId:resource.id,createdAt:new Date().toISOString()};}
function outbox(event,record,privateData={}){return{id:outboxId(),event,status:'PENDING',attempts:0,fence:0,organizationId:record.organizationId,aggregateType:'invitation',aggregateId:record.id,payload:{invitationId:record.id,organizationId:record.organizationId,email:record.email,roles:record.roles,tokenVersion:record.tokenVersion,issuedAt:record.createdAt,expiresAt:record.expiresAt,...privateData},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};}
export default InvitationService;
