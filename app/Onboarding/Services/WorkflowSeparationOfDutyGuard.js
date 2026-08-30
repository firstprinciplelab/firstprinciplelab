'use strict';
import { OnboardingAuthorizationError } from '../Errors/OnboardingErrors.js';
export class WorkflowSeparationOfDutyGuard {
  constructor(options={}){this.assignments=options.assignments;this.conflicts=options.conflicts;this.stepUp=options.stepUp;this.highRisk=new Set(options.highRiskTransitions||['approve','publish','approve_release','release','classify_verified','classify_refuted','classify_inconclusive']);}
  async assert(input={},actor={}){
    const assignment=await this.assignments.activeFor({organizationId:actor.organizationId,workflowInstanceId:input.workflowInstanceId,subjectRevision:input.subjectRevision,reviewerAccountId:actor.id,reviewRole:input.reviewRole,status:'ACTIVE'});
    if(!assignment)throw new OnboardingAuthorizationError('An active revision-bound reviewer assignment is required.');
    const conflict=await this.conflicts.latest({organizationId:actor.organizationId,workflowInstanceId:input.workflowInstanceId,subjectRevision:input.subjectRevision,reviewerAccountId:actor.id});
    this.conflicts.policy.assertMayReview(conflict);
    if(this.highRisk.has(String(input.transition)))await this.stepUp.assert({sessionId:actor.sessionId,action:`workflow:${input.transition}`,subjectId:input.subjectId,subjectRevision:input.subjectRevision},actor);
    return {assignment,conflict:conflict||null};
  }
}
export default WorkflowSeparationOfDutyGuard;
