

'use strict';

async function index(collection, keys, options) {
  try { await collection.createIndex(keys, options); }
  catch (error) {
    if (error?.codeName === 'IndexOptionsConflict' || error?.code === 85 || /already exists/i.test(String(error?.message || ''))) return;
    throw error;
  }
}

export async function up({ db }) {
  if (!db?.collection) throw new TypeError('RawMongo database binding is required for multi-actor onboarding hardening.');
  await index(db.collection('fpl_invitations'), { tokenDigest: 1 }, { unique: true, sparse: true, name: 'fpl_invitations_token_digest' });
  await index(db.collection('fpl_invitations'), { acceptedAccountId: 1, acceptedAt: -1 }, { sparse: true, name: 'fpl_invitations_accepted_account' });
  await index(db.collection('fpl_reviewer_assignments'), {
    organizationId: 1, workflowInstanceId: 1, subjectRevision: 1,
    reviewerAccountId: 1, reviewRole: 1,
  }, {
    unique: true, name: 'fpl_reviewer_assignments_active_unique',
    partialFilterExpression: { status: 'ACTIVE' },
  });
  await index(db.collection('fpl_onboarding_audit'), { action: 1, createdAt: -1 }, { name: 'fpl_onboarding_audit_action' });
  await index(db.collection('fpl_onboarding_audit'), { resourceType: 1, resourceId: 1, createdAt: -1 }, { name: 'fpl_onboarding_audit_resource' });
  const memberships = db.collection(process.env.FPL_MEMBERSHIPS_COLLECTION || 'fpl_organization_memberships');
  await index(memberships, { invitationId: 1 }, { unique: true, sparse: true, name: 'fpl_memberships_invitation_unique' });
  await index(memberships, { status: 1, updatedAt: -1 }, { name: 'fpl_memberships_status_timeline' });
}

export async function down({ db }) {
  const memberships = process.env.FPL_MEMBERSHIPS_COLLECTION || 'fpl_organization_memberships';
  const operations = [
    ['fpl_invitations', 'fpl_invitations_token_digest'],
    ['fpl_invitations', 'fpl_invitations_accepted_account'],
    ['fpl_reviewer_assignments', 'fpl_reviewer_assignments_active_unique'],
    ['fpl_onboarding_audit', 'fpl_onboarding_audit_action'],
    ['fpl_onboarding_audit', 'fpl_onboarding_audit_resource'],
    [memberships, 'fpl_memberships_invitation_unique'],
    [memberships, 'fpl_memberships_status_timeline'],
  ];
  for (const [collection, name] of operations) {
    try { await db.collection(collection).dropIndex(name); }
    catch (error) { if (error?.codeName !== 'IndexNotFound' && error?.code !== 27) throw error; }
  }
}

export default { up, down };
