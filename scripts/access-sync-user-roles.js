// scripts/access-sync-user-roles.js

import { Application } from '../src/foundation/Application.js';
import { User } from '../app/Models/User.js';

const app = new Application(process.cwd());

await app.boot();
await app.mongo().ready();

try {
  const access = app.resolve('access');

  if (!access || typeof access.syncRoles !== 'function') {
    throw new Error('Access manager is unavailable or does not expose syncRoles().');
  }

  if (typeof access.syncDefaults === 'function') {
    await access.syncDefaults();
  }

  const users = await User.query().get();

  let synced = 0;
  let skipped = 0;

  for (const user of users) {
    const role = String(user.get('role') || '').trim().toLowerCase();

    if (!role) {
      skipped++;
      continue;
    }

    await access.syncRoles(user, [role], { guard: 'web' });
    synced++;

    console.log(`Synced ${user.get('email') || user.get('_id')} → ${role}`);
  }

  console.log({ ok: true, synced, skipped });
} finally {
  await app.shutdown?.();
}