'use strict';

class ValidationDatabaseAdapter {
  async unique(_query) { throw new Error('ValidationDatabaseAdapter.unique() must be implemented.'); }
  async exists(_query) { throw new Error('ValidationDatabaseAdapter.exists() must be implemented.'); }
  async uniqueMany(queries = []) { return await Promise.all(queries.map((query) => this.unique(query))); }
  async existsMany(queries = []) { return await Promise.all(queries.map((query) => this.exists(query))); }
  health() { return { ok: true, available: true, capabilities: ['unique', 'exists'] }; }
  async close() {}
}

module.exports = { ValidationDatabaseAdapter };
