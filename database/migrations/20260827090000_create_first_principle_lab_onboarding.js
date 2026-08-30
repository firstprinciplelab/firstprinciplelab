'use strict';
async function ensure(db,name){try{await db.createCollection?.(name);}catch(error){if(error?.code!==48&&error?.codeName!=='NamespaceExists'&&!/exist/i.test(String(error?.message||'')))throw error;}return db.collection(name);}
export async function up({db}){if(!db?.collection)throw new TypeError('RawMongo database binding is required for onboarding migration.');
  const definitions={
    fpl_invitations:[[{id:1},{unique:true,name:'fpl_invitations_id'}],[{organizationId:1,email:1,status:1,createdAt:-1},{name:'fpl_invitations_recipient'}],[{expiresAt:1},{name:'fpl_invitations_expiry'}]],
    fpl_reviewer_assignments:[[{id:1},{unique:true,name:'fpl_reviewer_assignments_id'}],[{organizationId:1,workflowInstanceId:1,subjectRevision:1,reviewerAccountId:1,status:1},{name:'fpl_reviewer_assignments_authority'}],[{expiresAt:1},{sparse:true,name:'fpl_reviewer_assignments_expiry'}]],
    fpl_conflict_declarations:[[{id:1},{unique:true,name:'fpl_conflicts_id'}],[{organizationId:1,workflowInstanceId:1,subjectRevision:1,reviewerAccountId:1,createdAt:-1},{name:'fpl_conflicts_review'}]],
    fpl_step_up_challenges:[[{id:1},{unique:true,name:'fpl_step_up_challenges_id'}],[{actorId:1,sessionId:1,status:1,expiresAt:1},{name:'fpl_step_up_challenges_actor'}],[{expiresAt:1},{expireAfterSeconds:0,name:'fpl_step_up_challenges_ttl'}]],
    fpl_step_up_receipts:[[{alias:1},{unique:true,name:'fpl_step_up_receipts_alias'}],[{actorId:1,sessionId:1,expiresAt:1},{name:'fpl_step_up_receipts_actor'}],[{expiresAt:1},{expireAfterSeconds:0,name:'fpl_step_up_receipts_ttl'}]],
    fpl_membership_lifecycle:[[{id:1},{unique:true,name:'fpl_membership_lifecycle_id'}],[{membershipId:1,createdAt:-1},{name:'fpl_membership_lifecycle_member'}]],
    fpl_onboarding_audit:[[{id:1},{unique:true,name:'fpl_onboarding_audit_id'}],[{organizationId:1,createdAt:-1},{name:'fpl_onboarding_audit_org'}],[{actorId:1,createdAt:-1},{name:'fpl_onboarding_audit_actor'}]],
    fpl_onboarding_outbox:[[{id:1},{unique:true,name:'fpl_onboarding_outbox_id'}],[{status:1,nextAttemptAt:1,leaseExpiresAt:1,createdAt:1},{name:'fpl_onboarding_outbox_claim'}],[{owner:1,fence:1,status:1},{name:'fpl_onboarding_outbox_owner_fence'}],[{aggregateType:1,aggregateId:1,createdAt:-1},{name:'fpl_onboarding_outbox_aggregate'}]],
  };
  for(const [name,indexes] of Object.entries(definitions)){const collection=await ensure(db,name);for(const [keys,options] of indexes)await collection.createIndex(keys,options);}
}
export async function down({db}){for(const name of ['fpl_onboarding_outbox','fpl_onboarding_audit','fpl_membership_lifecycle','fpl_step_up_receipts','fpl_step_up_challenges','fpl_conflict_declarations','fpl_reviewer_assignments','fpl_invitations']){try{await db.collection(name).drop();}catch(error){if(error?.code!==26&&error?.codeName!=='NamespaceNotFound')throw error;}}}
export default {up,down};
