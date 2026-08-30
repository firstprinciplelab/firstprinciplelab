'use strict';
import { auditId, outboxId } from '../Support/ids.js';
export class MembershipLifecycleService {
  constructor(options={}){this.identity=options.identity;this.onboarding=options.repository;this.assignments=options.assignments;}
  async offboard(input={},actor={}){
    const membership=await this.identity.repository?.findMembership?.({id:input.membershipId})||await this.identity.findMembership?.(input.membershipId);if(!membership)return null;
    return await this.onboarding.transaction(async(repo)=>{
      const updated=await this.identity.repository?.updateMembership?.(membership.id,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor.id,revocationReason:String(input.reason||'')},membership.version);
      for(const assignment of await repo.listAssignments({reviewerMembershipId:membership.id,status:'ACTIVE'}))await repo.updateAssignment(assignment.id,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor.id},assignment.version);
      for(const session of await this.identity.listSessions?.(membership.accountId)||[])await this.identity.revokeSession?.(session.id,actor,'MEMBER_OFFBOARDED');
      const event={id:`lifecycle:${membership.id}:${Date.now()}`,type:'MEMBER_OFFBOARDED',membershipId:membership.id,accountId:membership.accountId,organizationId:membership.organizationId,actorId:actor.id,reason:String(input.reason||''),createdAt:new Date().toISOString()};
      await repo.appendLifecycle?.(event);await repo.appendAudit({id:auditId(),action:'MEMBER_OFFBOARDED',actorId:actor.id,organizationId:membership.organizationId,resourceType:'membership',resourceId:membership.id,createdAt:event.createdAt});await repo.appendOutbox({id:outboxId(),event:'OnboardingMemberOffboarded',status:'PENDING',attempts:0,fence:0,organizationId:membership.organizationId,aggregateType:'membership',aggregateId:membership.id,payload:{membershipId:membership.id,accountId:membership.accountId},createdAt:event.createdAt,updatedAt:event.createdAt});return updated||event;
    });
  }
}
export default MembershipLifecycleService;
