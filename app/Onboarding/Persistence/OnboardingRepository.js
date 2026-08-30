'use strict';
export default class OnboardingRepository {
  async transaction(work) { return await work(this); }
  async createInvitation() { throw new Error('createInvitation() not implemented'); }
  async updateInvitation() { throw new Error('updateInvitation() not implemented'); }
  async findInvitation() { return null; }
  async findInvitationByEmail() { return null; }
  async listInvitations() { return []; }
  async createAssignment() { throw new Error('createAssignment() not implemented'); }
  async updateAssignment() { throw new Error('updateAssignment() not implemented'); }
  async findAssignment() { return null; }
  async findActiveAssignment() { return null; }
  async listAssignments() { return []; }
  async createConflict() { throw new Error('createConflict() not implemented'); }
  async updateConflict() { throw new Error('updateConflict() not implemented'); }
  async findConflict() { return null; }
  async createChallenge() { throw new Error('createChallenge() not implemented'); }
  async consumeChallenge() { throw new Error('consumeChallenge() not implemented'); }
  async findChallenge() { return null; }
  async upsertReceipt() { throw new Error('upsertReceipt() not implemented'); }
  async findReceipt() { return null; }
  async appendAudit() { throw new Error('appendAudit() not implemented'); }
  async appendOutbox() { throw new Error('appendOutbox() not implemented'); }
  async listOutbox() { return []; }
  async claimOutbox() { return []; }
  async completeOutbox() { return false; }
  async retryOutbox() { return false; }
  async deadLetterOutbox() { return false; }
  async diagnostics() { return {}; }
}
