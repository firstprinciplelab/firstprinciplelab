'use strict';

export default class FileStore {
  async beginQuarantineWrite() { throw new Error('beginQuarantineWrite() is not implemented.'); }
  async openQuarantineRead() { throw new Error('openQuarantineRead() is not implemented.'); }
  async promote() { throw new Error('promote() is not implemented.'); }
  async openRead() { throw new Error('openRead() is not implemented.'); }
  async stat() { throw new Error('stat() is not implemented.'); }
  async delete() { throw new Error('delete() is not implemented.'); }
  async deleteQuarantine() { throw new Error('deleteQuarantine() is not implemented.'); }
  async listKeys() { return []; }
}
