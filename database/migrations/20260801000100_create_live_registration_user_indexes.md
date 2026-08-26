'use strict';

import { Schema } from '#rawmongo';

export default class CreateLiveRegistrationUserIndexes {
  async up() {
    await Schema.ensureCollection('users');
    await Schema.table('users', (collection) => {
      collection.index({ email: 1 }, { unique: true, name: 'users_unique_email' });
      collection.index({ username: 1 }, { unique: true, name: 'users_unique_username' });
      collection.index({ status: 1, createdAt: -1 }, { name: 'users_status_created_at' });
    }, { failFast: true });
  }

  async down() {
    await Schema.dropIndexIfExists('users', 'users_unique_email');
    await Schema.dropIndexIfExists('users', 'users_unique_username');
    await Schema.dropIndexIfExists('users', 'users_status_created_at');
  }
}
