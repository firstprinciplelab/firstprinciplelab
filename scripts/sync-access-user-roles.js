// scripts/sync-access-user-roles.js

import { Application } from '../src/foundation/Application.js';
import { User } from '../app/Models/User.js';

function normalizeRole(value) {
  const role = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');

  if (role === 'employee') return 'staff';
  if (role === 'cashier') return 'staff';
  if (role === 'server') return 'staff';
  if (role === 'bartender') return 'staff';

  return role || 'customer';
}

const app = new Application(process.cwd());

await app.boot();
await app.mongo().ready();

try {
  const access = app.resolve('access');

  if (!access || typeof access.syncRoles !== 'function') {
    throw new Error('Access manager is not available or does not expose syncRoles().');
  }

  const users = await User.query().get();

  let synced = 0;
  let skipped = 0;

  for (const user of users) {
    const email = user.get?.('email') || String(user.get?.('_id') || '');
    const role = normalizeRole(user.get?.('role'));

    if (!role) {
      skipped++;
      console.log(`[skip] ${email}: missing role`);
      continue;
    }

    await access.syncRoles(user, [role], { guard: 'web' });
    synced++;

    console.log(`[sync] ${email} -> ${role}`);
  }

  console.log(JSON.stringify({ ok: true, synced, skipped }, null, 2));
} finally {
  await app.shutdown?.();
}