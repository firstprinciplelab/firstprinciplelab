// We assume 'rawnode-rawmongo' is the driver you mentioned.
// If testing locally without it, you can swap this import for a mock.
import { MongoClient } from 'mongodb'; // Standard driver fallback for this example if rawmongo isn't installed
// import { connect } from 'rawnode-rawmongo'; 

export class ConnectionFactory {
  constructor(config) {
    this.config = config;
    this.client = null;
    this.db = null;
  }

  async connect() {
    if (this.db) return this.db;

    const url = this.config.url || 'mongodb://localhost:27017';
    const dbName = this.config.database || 'rawnode';

    // Implementation wrapper
    // In a real scenario using your rawnode-rawmongo:
    // this.client = await connect(url);
    
    // Using standard primitive/driver for functionality in this skeleton:
    this.client = new MongoClient(url);
    await this.client.connect();
    
    this.db = this.client.db(dbName);
    console.log(`[Database] Connected to ${dbName}`);
    
    return this.db;
  }

  getDb() {
    if (!this.db) throw new Error('Database not connected. Call connect() first.');
    return this.db;
  }
}