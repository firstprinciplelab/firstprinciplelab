'use strict';

class ValidationDatabaseAdapter {
  async unique(_query) { throw new Error('ValidationDatabaseAdapter.unique() must be implemented.'); }
  async exists(_query) { throw new Error('ValidationDatabaseAdapter.exists() must be implemented.'); }
  async close() {}
}

module.exports = { ValidationDatabaseAdapter };
