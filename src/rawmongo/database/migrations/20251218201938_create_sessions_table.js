
import { Schema } from '../../index.js';

export default class CreateSessionsTable {
  async up() {
    await Schema.create('sessions', (collection) => {
      // table.string('name').index()

      // 1. Primary Key is the Session ID
      // (No need to define _id explicitly,   handled by Mongo)

      // 2. TTL Index
      // "expireAfterSeconds: 0" means delete exactly when 'expires_at' date is reached.
      collection.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
