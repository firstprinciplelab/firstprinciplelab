'use strict';

export default class StudioRepository {
  async transaction(callback) { return callback(this); }
  async createEngagement() { throw new Error('createEngagement() is not implemented.'); }
  async getEngagement() { throw new Error('getEngagement() is not implemented.'); }
  async listInstitutionEngagements() { throw new Error('listInstitutionEngagements() is not implemented.'); }
  async listClientEngagements() { throw new Error('listClientEngagements() is not implemented.'); }
  async updateEngagement() { throw new Error('updateEngagement() is not implemented.'); }
  async createRecord() { throw new Error('createRecord() is not implemented.'); }
  async getRecord() { throw new Error('getRecord() is not implemented.'); }
  async updateRecord() { throw new Error('updateRecord() is not implemented.'); }
  async listRecords() { throw new Error('listRecords() is not implemented.'); }
  async appendAudit() { throw new Error('appendAudit() is not implemented.'); }
  async listAudit() { throw new Error('listAudit() is not implemented.'); }
  async appendOutbox() { throw new Error('appendOutbox() is not implemented.'); }
  async listOutbox() { throw new Error('listOutbox() is not implemented.'); }
  async saveClientProjection() { throw new Error('saveClientProjection() is not implemented.'); }
  async getClientProjection() { throw new Error('getClientProjection() is not implemented.'); }
  async diagnostics() { return {}; }
}
