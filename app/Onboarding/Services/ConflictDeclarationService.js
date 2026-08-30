'use strict';
import ConflictDeclaration from '../Contracts/ConflictDeclaration.js';
import { conflictId, auditId } from '../Support/ids.js';
export class ConflictDeclarationService {
  constructor(options={}){this.repository=options.repository;this.policy=options.policy;}
  async declare(input={},actor={}){const record=new ConflictDeclaration({...input,id:conflictId(),declaredBy:actor.id,status:this.policy.normalizeStatus(input.status),createdAt:new Date().toISOString(),version:1});await this.repository.transaction(async(repo)=>{await repo.createConflict({...record});await repo.appendAudit({id:auditId(),action:'CONFLICT_DECLARED',actorId:actor.id,organizationId:record.organizationId,resourceType:'conflict-declaration',resourceId:record.id,createdAt:new Date().toISOString(),details:{status:record.status}});});return record;}
  async latest(input={}){return await this.repository.findConflict(input);}
  async resolve(id,input={},actor={}){return await this.repository.transaction(async(repo)=>{const current=await repo.findConflict({id});if(!current)return null;const updated=await repo.updateConflict(id,{status:'RESOLVED',resolvedAt:new Date().toISOString(),resolvedBy:actor.id,resolution:String(input.resolution||'')},current.version);await repo.appendAudit({id:auditId(),action:'CONFLICT_RESOLVED',actorId:actor.id,resourceType:'conflict-declaration',resourceId:id,createdAt:new Date().toISOString()});return updated;});}
}
export default ConflictDeclarationService;
