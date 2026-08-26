
'use strict';

// src/rawmongo/driver/admin.js

/**
 * Admin
 * Helper for running server-level administrative commands.
 * Commands are always executed against the 'admin' database.
 */
export class Admin {
  /**
   * @param {Db} db - A Db instance (used to access the client)
   */
  constructor(db) {
    this.db = db;
  }

  /**
   * Execute a command against the 'admin' database.
   * @param {Object} command 
   * @param {Object} options 
   */
  async command(command, options = {}) {
    return this.db.client.executeCommand('admin', command, options);
  }

  // ==========================================
  // Server & Cluster Info
  // ==========================================

  /**
   * Get the build information for the server.
   */
  async buildInfo(options = {}) {
    return this.command({ buildInfo: 1 }, options);
  }

  /**
   * Get the current status of the server.
   */
  async serverStatus(options = {}) {
    return this.command({ serverStatus: 1 }, options);
  }

  /**
   * Check if the server is alive.
   */
  async ping(options = {}) {
    return this.command({ ping: 1 }, options);
  }

  /**
   * List all databases on the server.
   */
  async listDatabases(options = {}) {
    return this.command({ listDatabases: 1 }, options);
  }

  /**
   * Get the status of the replica set (if applicable).
   */
  async replSetGetStatus(options = {}) {
    return this.command({ replSetGetStatus: 1 }, options);
  }

  /**
   * Validate a collection's data structures.
   * @param {string} collectionName 
   * @param {Object} options 
   */
  async validateCollection(collectionName, options = {}) {
    const cmd = {
      validate: collectionName,
      ...options
    };
    // Note: 'validate' command usually runs on the SPECIFIC db, not always admin.
    // However, the official Admin class runs it on the context DB provided.
    // If this Admin instance was created via db.admin(), strictly speaking
    // Admin commands run on 'admin', but validate is db-scoped.
    // FOR SAFETY: In the official driver, `validateCollection` exists on `Admin` 
    // but implies checking the DB that spawned the admin instance? 
    // Actually, usually `validate` is run via `db.command()`. 
    // If we strictly follow the 'admin' db rule for this class, this might fail for 
    // user DBs. But for full API parity, we implement it here executing on the 
    // *original* db name if meant for a specific collection, or 'admin' if system.
    
    // Correction: The `Admin` class in official driver is strictly for Admin DB commands.
    // `validate` is often found on `Db` or `Collection`. 
    // IF the user wants it here, we will execute it against the PARENT db 
    // (this.db.databaseName) rather than forced 'admin', 
    // OR we assume the user is validating an admin collection.
    
    // Implementation Decision: Use the client's executeCommand with the PARENT database 
    // name, not forced 'admin', because one usually validates their own data.
    return this.db.client.executeCommand(this.db.databaseName, cmd, options);
  }
}
