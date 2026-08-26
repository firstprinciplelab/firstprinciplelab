// database/indexes/users.js

import { User } from '#models/User.js';

export async function syncUserIndexes() {
  await User.createIndexes([
    { key: { email: 1 }, name: 'users_email_unique', unique: true },
    { key: { username: 1 }, name: 'users_username_unique', unique: true },
    { key: { email_verification_token_hash: 1 }, name: 'users_email_verification_token_hash_idx', sparse: true },
    { key: { status: 1, createdAt: -1 }, name: 'users_status_created_idx' },
  ]);
}