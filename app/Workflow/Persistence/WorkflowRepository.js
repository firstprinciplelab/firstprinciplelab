'use strict';

import { WorkflowPersistenceError } from '../Errors/WorkflowErrors.js';

export class WorkflowRepository {
  async withTransaction(_operation) {
    throw new WorkflowPersistenceError('WorkflowRepository.withTransaction() is not implemented.');
  }

  async saveDefinition(_definition) {
    throw new WorkflowPersistenceError('WorkflowRepository.saveDefinition() is not implemented.');
  }

  async createInstance(_instance) {
    throw new WorkflowPersistenceError('WorkflowRepository.createInstance() is not implemented.');
  }

  async getInstance(_id) {
    throw new WorkflowPersistenceError('WorkflowRepository.getInstance() is not implemented.');
  }

  async findInstanceBySubject(_subjectType, _subjectId) {
    throw new WorkflowPersistenceError('WorkflowRepository.findInstanceBySubject() is not implemented.');
  }

  async compareAndSetInstance(_id, _expectedVersion, _next) {
    throw new WorkflowPersistenceError('WorkflowRepository.compareAndSetInstance() is not implemented.');
  }

  async snapshot(_instanceId) {
    throw new WorkflowPersistenceError('WorkflowRepository.snapshot() is not implemented.');
  }

  async listInstances(_query = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.listInstances() is not implemented.');
  }

  async listTasks(_query = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.listTasks() is not implemented.');
  }

  async getIdempotency(_instanceId, _key) {
    throw new WorkflowPersistenceError('WorkflowRepository.getIdempotency() is not implemented.');
  }

  async saveIdempotency(_entry) {
    throw new WorkflowPersistenceError('WorkflowRepository.saveIdempotency() is not implemented.');
  }

  async claimOutbox(_options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.claimOutbox() is not implemented.');
  }

  async renewOutboxLease(_id, _options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.renewOutboxLease() is not implemented.');
  }

  async completeOutbox(_id, _options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.completeOutbox() is not implemented.');
  }

  async retryOutbox(_id, _options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.retryOutbox() is not implemented.');
  }

  async deadLetterOutbox(_id, _options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.deadLetterOutbox() is not implemented.');
  }

  async getOutbox(_id) {
    throw new WorkflowPersistenceError('WorkflowRepository.getOutbox() is not implemented.');
  }

  async listOutbox(_query = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.listOutbox() is not implemented.');
  }

  async replayOutbox(_id, _options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.replayOutbox() is not implemented.');
  }

  async purgeOutbox(_options = {}) {
    throw new WorkflowPersistenceError('WorkflowRepository.purgeOutbox() is not implemented.');
  }

  async outboxDiagnostics() { return {}; }
}

export default WorkflowRepository;
