'use strict';

// src/rawmongo/driver/db.js

import { Collection } from './collection.js';
//import { ReadPreference } from './read_preference.js'; // Optional stub if not yet created
import { Admin } from './admin.js';

import { ChangeStream } from './change_stream.js';
import { AggregationCursor } from './cursor.js'; // Ensure imported
import { classifyCommand } from '../core/operation-context.js';
import { pickExecutionOptions, stripExecutionOptions } from '../operations/options.js';

const LIST_COLLECTIONS_COMMAND_OPTION_KEYS = Object.freeze([
  'nameOnly',
  'authorizedCollections',
  'comment',
]);

function listCollectionsCommand(filter = {}, options = {}) {
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) {
    throw new TypeError('Db.getCollectionInfos(filter, options): filter must be an object.');
  }

  const command = {
    listCollections: 1,
    filter: { ...filter },
  };

  for (const key of LIST_COLLECTIONS_COMMAND_OPTION_KEYS) {
    if (options?.[key] !== undefined) command[key] = options[key];
  }

  const cursor = options?.cursor;
  if (cursor !== undefined) {
    if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) {
      throw new TypeError('listCollections cursor option must be an object.');
    }
    command.cursor = { ...cursor };
  }

  if (options?.batchSize !== undefined) {
    const batchSize = Number(options.batchSize);
    if (!Number.isSafeInteger(batchSize) || batchSize < 0) {
      throw new TypeError('listCollections batchSize must be a non-negative safe integer.');
    }
    command.cursor = { ...(command.cursor || {}), batchSize };
  }

  return command;
}

/**
 * Represents a MongoDB Database.
 * The core command hub for database-level operations.
 */
export class Db {
  /**
   * @param {MongoClient} client
   * @param {string} databaseName
   * @param {Object} options
   */
  constructor(client, databaseName, options = {}) {
    this.client = client;
    this.databaseName = databaseName;
    this.options = options;
    
    // 6️⃣ Read/Write Concern & Preferences
    this.readPreference = options.readPreference || 'primary';
    this.readConcern = options.readConcern;
    this.writeConcern = options.writeConcern;
  }

  // ==========================================
  // 1️⃣ Collection Access & Management
  // ==========================================

  /**
   * Get a Collection instance.
   * @param {string} name - The name of the collection
   * @returns {Collection}
   */
  collection(name, options = {}) {
    return new Collection(this, name, options);
  }

  /**
   * Create a collection explicitly.
   * @param {string} name 
   * @param {Object} options 
   */
  async createCollection(name, options = {}) {
    return this.command({ create: name, ...stripExecutionOptions(options) }, pickExecutionOptions(options));
  }

  /**
   * Drop a collection.
   * @param {string} name 
   */
  async dropCollection(name, options = {}) {
    return this.command({ drop: name, ...stripExecutionOptions(options) }, pickExecutionOptions(options));
  }

  /**
   * Rename a collection.
   * Note: This must be run against the 'admin' db effectively.
   * @param {string} fromCollection 
   * @param {string} toCollection 
   * @param {Object} options 
   */
  async renameCollection(fromCollection, toCollection, options = {}) {
    // renameCollection command must be run against the 'admin' database.
    const commandOptions = stripExecutionOptions(options);
    const cmd = {
      renameCollection: `${this.databaseName}.${fromCollection}`,
      to: `${this.databaseName}.${toCollection}`,
      dropTarget: commandOptions.dropTarget === true,
      ...commandOptions,
    };
    return this.client.executeCommand('admin', cmd, pickExecutionOptions(options));
  }

  /**
   * Fetch all collections in the database.
   * @param {Object} options 
   * @returns {Promise<Collection[]>}
   */
  async collections(options = {}) {
    const filter = options?.filter === undefined ? {} : options.filter;
    const res = await this.command(
      listCollectionsCommand(filter, options),
      pickExecutionOptions(options),
    );
    const batch = res.cursor?.firstBatch || [];
    // Convert raw info objects to Collection instances
    return batch.map(info => new Collection(this, info.name));
  }

  // ==========================================
  // 2️⃣ Database Lifecycle
  // ==========================================

  /**
   * Drop the current database.
   */
  async dropDatabase() {
    return this.command({ dropDatabase: 1 });
  }

  /**
   * Get database statistics.
   * @param {Object} options 
   */
  async stats(options = {}) {
    return this.command({ dbStats: 1, scale: options.scale || 1 });
  }

  // ==========================================
  // 3️⃣ Commands & Low-Level Access
  // ==========================================

  /**
   * Execute a database-level command.
   * @param {Object} command - The command to execute
   * @returns {Promise<Object>}
   */
  async command(command, options = {}) {
    if (!command || typeof command !== 'object' || Array.isArray(command)) {
      throw new TypeError('Db.command(command, options): command must be an object.');
    }

    // Never mutate caller-owned command objects. Concern defaults are injected
    // only when the server command accepts them; read preference remains a
    // driver execution option rather than leaking into ordinary commands.
    const cmd = { ...command };
    const classification = classifyCommand(cmd, options);
    const session = options.session;

    if (classification.read && cmd.readConcern === undefined && this.readConcern !== undefined) {
      cmd.readConcern = typeof this.readConcern === 'string' ? { level: this.readConcern } : this.readConcern;
    }
    if ((classification.write || classification.transactionCommand)
      && cmd.writeConcern === undefined
      && this.writeConcern !== undefined
      && !session?.inTransaction) {
      cmd.writeConcern = typeof this.writeConcern === 'string' ? { w: this.writeConcern } : this.writeConcern;
    }

    const execution = { ...pickExecutionOptions(options), ...options };
    if (execution.readPreference === undefined && this.readPreference !== undefined) {
      execution.readPreference = this.readPreference;
    }
    return this.client.executeCommand(this.databaseName, cmd, execution);
  }

  /**
   * Return a Db instance for the 'admin' database.
   */
/**
   * Return an Admin instance for this database.
   * @returns {Admin}
   */
  admin() {
    return new Admin(this);
  }

  /**
   * Execute a command against the admin database.
   * (Internal/Legacy helper)
   */
  async executeDbAdminCommand(command, options = {}) {
    return this.client.executeCommand('admin', command, options);
  }

  // ==========================================
  // 4️⃣ Index Management (Database-Scoped)
  // These proxy to collection commands.
  // ==========================================

  async createIndex(collectionName, indexSpec, options = {}) {
    return this.createIndexes(collectionName, [ { key: indexSpec, ...options } ]);
  }

  async createIndexes(collectionName, indexSpecs, options = {}) {
    if (!Array.isArray(indexSpecs) || indexSpecs.length === 0) {
      throw new TypeError('Db.createIndexes(collectionName, indexSpecs): indexSpecs must be a non-empty array.');
    }
    // Clone every index specification so generated names never mutate the
    // application configuration or migration blueprint that supplied it.
    const indexes = indexSpecs.map((source, index) => {
      if (!source || typeof source !== 'object' || Array.isArray(source)) {
        throw new TypeError(`Index specification ${index} must be an object.`);
      }
      const spec = { ...source, key: { ...(source.key || {}) } };
      if (!Object.keys(spec.key).length) throw new TypeError(`Index specification ${index} requires a key document.`);
      if (!spec.name) spec.name = Object.entries(spec.key).map(([key, value]) => `${key}_${value}`).join('_');
      return spec;
    });

    const { signal, session, timeoutMS, deadline, readPreference, ...commandOptions } = options || {};
    const cmd = { createIndexes: collectionName, indexes, ...commandOptions };
    return this.command(cmd, { signal, session, timeoutMS, deadline, readPreference });
  }

  async dropIndex(collectionName, indexName, options = {}) {
    const cmd = {
      dropIndexes: collectionName,
      index: indexName,
      ...options
    };
    return this.command(cmd);
  }

  async dropIndexes(collectionName, options = {}) {
    return this.dropIndex(collectionName, '*', options);
  }

  async listIndexes(collectionName, options = {}) {
    const commandOptions = {};
    for (const key of ['batchSize', 'maxTimeMS', 'comment', 'includeBuildUUIDs']) {
      if (options[key] !== undefined) commandOptions[key] = options[key];
    }
    if (commandOptions.batchSize !== undefined) {
      commandOptions.cursor = { batchSize: commandOptions.batchSize };
      delete commandOptions.batchSize;
    }
    const res = await this.command(
      { listIndexes: collectionName, ...commandOptions },
      pickExecutionOptions(options),
    );
    return res.cursor?.firstBatch || [];
  }

  async indexInformation(collectionName, options = {}) {
    const indexes = await this.listIndexes(collectionName, options);
    // Transform into object map { name: [[key, direction], ...] }
    const info = {};
    for (const idx of indexes) {
      info[idx.name] = Object.entries(idx.key);
    }
    return info;
  }

  // ==========================================
  // 5️⃣ User & Authentication (Legacy/Admin)
  // ==========================================

  async addUser(username, password, options = {}) {
    const cmd = {
      createUser: username,
      pwd: password,
      roles: options.roles || ['readWrite'],
      ...options
    };
    return this.command(cmd);
  }

  async removeUser(username, options = {}) {
    return this.command({ dropUser: username, ...options });
  }

  // 'authenticate' and 'logout' are largely deprecated in modern drivers 
  // (auth happens at connection handshake), but stubbing them for compat:
  async authenticate() {
    throw new Error('authenticate() is not supported. Provide auth credentials in connection string.');
  }
  
  async logout() {
    // No-op or simply close client? Usually no-op in modern drivers.
    return { ok: 1 };
  }
  /**
   * Watch for changes on the entire database.
   */
  watch(pipeline = [], options = {}) {
    return new ChangeStream(this, pipeline, options);
  }

  /**
   * Run an aggregation pipeline on the database (e.g. $currentOp).
   */
  aggregate(pipeline, options = {}) {
     // DB-level aggregation usually targets collection '1' conceptually
     const ns = `${this.databaseName}.1`;
     return new AggregationCursor(this.client, ns, pipeline, { ...options, aggregate: 1 });
  }



  // ==========================================
  // 🐚 Shell Compatibility & Helpers
  // ==========================================

  /**
   * Returns the current connection object.
   */
  getMongo() {
    return this.client;
  }

  /**
   * Returns the current database name.
   */
  getName() {
    return this.databaseName;
  }

  /**
   * Returns a collection object (Alias for .collection()).
   * Useful for reserved names or shell parity.
   */
  getCollection(name) {
    return this.collection(name);
  }

  /**
   * Accesses another database without switching the current db instance.
   */
  getSiblingDB(name) {
    return this.client.db(name);
  }

  /**
   * Runs an arbitrary database command (Alias for .command()).
   */
  async runCommand(command, options = {}) {
    return this.command(command, options);
  }

  // ==========================================
  // 👁️ Views & Collections Management
  // ==========================================

  /**
   * Creates a view.
   * @param {string} name - Name of the view to create
   * @param {string} source - Name of the source collection
   * @param {Array} pipeline - Aggregation pipeline
   */
  async createView(name, source, pipeline, options = {}) {
    const cmd = {
      create: name,
      viewOn: source,
      pipeline: pipeline,
      ...options
    };
    return this.command(cmd);
  }

  /**
   * Returns info on collections and views.
   */
  async getCollectionInfos(filter = {}, options = {}) {
    const res = await this.command(
      listCollectionsCommand(filter, options),
      pickExecutionOptions(options),
    );
    return res.cursor?.firstBatch || [];
  }

  /**
   * Lists names of all collections and views.
   */
  async getCollectionNames() {
    const infos = await this.getCollectionInfos();
    return infos.map(info => info.name);
  }

  // ==========================================
  // ⚙️ Admin & Profiling
  // ==========================================

  /**
   * Lists all database commands provided by the server.
   */
  async listCommands() {
    return this.command({ listCommands: 1 });
  }

  /**
   * Returns the current profiling level and slowms setting.
   */
  async getProfilingStatus() {
    return this.command({ profile: -1 });
  }

  /**
   * Sets the database profiler level.
   * @param {number} level - 0=off, 1=slow ops, 2=all
   * @param {Object} options - { slowms: 100, ... }
   */
  async setProfilingLevel(level, options = {}) {
    const cmd = { profile: level, ...options };
    return this.command(cmd);
  }

  // ==========================================
  // 📝 Logging & Diagnostics (Admin Context)
  // ==========================================

  /**
   * Returns log verbosity settings (Must run on Admin).
   */
  async getLogComponents() {
    return this.client.executeCommand('admin', { getParameter: 1, logComponentVerbosity: 1 });
  }

  /**
   * Sets verbosity for log components (Must run on Admin).
   */
  async setLogLevel(level, component) {
    const verbosity = component ? { [component]: level } : { verbosity: level };
    return this.client.executeCommand('admin', { 
      setParameter: 1, 
      logComponentVerbosity: verbosity 
    });
  }

  // printShardingStatus is strictly a shell pretty-printer helper.
  // We can stub it or simply omit it as it requires complex formatting of config DB data.
  printShardingStatus() {
    console.warn("RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.");
  }

  commandHelp(command) {
      console.warn("RawMongo: commandHelp() is a shell-only documentation helper.");
  }
}
