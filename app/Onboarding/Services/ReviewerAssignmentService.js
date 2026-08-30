'use strict';
import ReviewerAssignment from '../Contracts/ReviewerAssignment.js';
import { assignmentId, auditId, outboxId } from '../Support/ids.js';
import { ONBOARDING_EVENTS } from '../Events/OnboardingEvents.js';
export class ReviewerAssignmentService {
  constructor(options={}){this.repository=options.repository;this.identity=options.identity;this.policy=options.policy;}
  async assign(input={},actor={}){
    const membership=await this.identity?.repository?.findMembership?.({id:input.reviewerMembershipId})||await this.identity?.findMembership?.(input.reviewerMembershipId)||input.membership;
    this.policy.validate({...input,membership,currentSubjectRevision:input.currentSubjectRevision||input.subjectRevision});
    const record=new ReviewerAssignment({...input,id:assignmentId(),assignedBy:actor.id,status:'ACTIVE',createdAt:new Date().toISOString(),version:1});
    return await this.repository.transaction(async(repo)=>{await repo.createAssignment({...record});await repo.appendAudit({id:auditId(),action:'REVIEWER_ASSIGNED',actorId:actor.id,organizationId:record.organizationId,resourceType:'reviewer-assignment',resourceId:record.id,createdAt:new Date().toISOString()});await repo.appendOutbox({id:outboxId(),event:ONBOARDING_EVENTS.REVIEWER_ASSIGNED,status:'PENDING',attempts:0,fence:0,organizationId:record.organizationId,aggregateType:'reviewer-assignment',aggregateId:record.id,payload:{assignmentId:record.id,reviewerAccountId:record.reviewerAccountId,domain:record.domain,workflowInstanceId:record.workflowInstanceId,reviewRole:record.reviewRole},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});return record;});
  }
  async revoke(id,actor={},reason=''){
    return await this.repository.transaction(async(repo)=>{const current=await repo.findAssignment(id);if(!current)return null;const updated=await repo.updateAssignment(id,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor.id,revocationReason:String(reason)},current.version);await repo.appendAudit({id:auditId(),action:'REVIEWER_ASSIGNMENT_REVOKED',actorId:actor.id,resourceType:'reviewer-assignment',resourceId:id,createdAt:new Date().toISOString()});return updated;});
  }
  async activeFor(input={}){return await this.repository.findActiveAssignment(input);}
}
export default ReviewerAssignmentService;
