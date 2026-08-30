'use strict';

export default class IdentityRepository {
  async transaction(_work) { throw new Error('IdentityRepository.transaction() is not implemented'); }
  async createOwnerBundle(_bundle, _options) { throw new Error('IdentityRepository.createOwnerBundle() is not implemented'); }
  async createPerson(_record, _options) { throw new Error('IdentityRepository.createPerson() is not implemented'); }
  async createAccount(_record, _options) { throw new Error('IdentityRepository.createAccount() is not implemented'); }
  async createMembership(_record, _options) { throw new Error('IdentityRepository.createMembership() is not implemented'); }
  async findMembership(_query, _options) { throw new Error('IdentityRepository.findMembership() is not implemented'); }
  async listMemberships(_query, _options) { throw new Error('IdentityRepository.listMemberships() is not implemented'); }
  async updateMembership(_id, _patch, _expectedVersion, _options) { throw new Error('IdentityRepository.updateMembership() is not implemented'); }
  async findAccountByEmail(_email, _options) { throw new Error('IdentityRepository.findAccountByEmail() is not implemented'); }
  async findIdentityByAccountId(_accountId, _options) { throw new Error('IdentityRepository.findIdentityByAccountId() is not implemented'); }
  async listRecipientIdentities(_query, _options) { throw new Error('IdentityRepository.listRecipientIdentities() is not implemented'); }
  async createSession(_record, _options) { throw new Error('IdentityRepository.createSession() is not implemented'); }
  async getSession(_id, _options) { throw new Error('IdentityRepository.getSession() is not implemented'); }
  async listSessions(_accountId, _options) { throw new Error('IdentityRepository.listSessions() is not implemented'); }
  async touchSession(_id, _patch, _options) { throw new Error('IdentityRepository.touchSession() is not implemented'); }
  async revokeSession(_id, _record, _options) { throw new Error('IdentityRepository.revokeSession() is not implemented'); }
  async createGovernanceException(_record, _options) { throw new Error('IdentityRepository.createGovernanceException() is not implemented'); }
  async getGovernanceException(_id, _options) { throw new Error('IdentityRepository.getGovernanceException() is not implemented'); }
  async consumeGovernanceException(_id, _record, _options) { throw new Error('IdentityRepository.consumeGovernanceException() is not implemented'); }
  async appendAudit(_record, _options) { throw new Error('IdentityRepository.appendAudit() is not implemented'); }
  async appendOutbox(_record, _options) { throw new Error('IdentityRepository.appendOutbox() is not implemented'); }
  async claimOutbox(_options) { throw new Error('IdentityRepository.claimOutbox() is not implemented'); }
  async renewOutboxLease(_id, _options) { throw new Error('IdentityRepository.renewOutboxLease() is not implemented'); }
  async completeOutbox(_id, _options) { throw new Error('IdentityRepository.completeOutbox() is not implemented'); }
  async retryOutbox(_id, _options) { throw new Error('IdentityRepository.retryOutbox() is not implemented'); }
  async deadLetterOutbox(_id, _options) { throw new Error('IdentityRepository.deadLetterOutbox() is not implemented'); }
  async getOutbox(_id) { throw new Error('IdentityRepository.getOutbox() is not implemented'); }
  async listOutbox(_query) { throw new Error('IdentityRepository.listOutbox() is not implemented'); }
  async replayOutbox(_id, _options) { throw new Error('IdentityRepository.replayOutbox() is not implemented'); }
  async purgeOutbox(_options) { throw new Error('IdentityRepository.purgeOutbox() is not implemented'); }
  async outboxDiagnostics() { return {}; }
  async saveProjection(_record, _options) { throw new Error('IdentityRepository.saveProjection() is not implemented'); }
  async getProjection(_subjectId, _revisionId, _options) { throw new Error('IdentityRepository.getProjection() is not implemented'); }
  async exportSnapshot() { throw new Error('IdentityRepository.exportSnapshot() is not implemented'); }
  async restoreSnapshot(_snapshot, _options) { throw new Error('IdentityRepository.restoreSnapshot() is not implemented'); }
  async diagnostics() { return {}; }
}
