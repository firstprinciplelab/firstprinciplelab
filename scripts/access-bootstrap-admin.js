// scripts/access-bootstrap-admin.js

import { Application } from '../src/foundation/Application.js';
import { User } from '../app/Models/User.js';

function arg(name, fallback = null) {
  const prefix = `--${name}=`;
  const found = process.argv.find((item) => item.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : fallback;
}

const email = arg('email', process.env.ADMIN_EMAIL);
const role = arg('role', 'admin');

if (!email) {
  console.error('Usage: node scripts/access-bootstrap-admin.js --email=you@example.com --role=admin');
  process.exit(1);
}

const app = new Application(process.cwd());

await app.boot();
await app.mongo().ready();

try {
  const access = app.resolve('access');

  if (!access) {
    throw new Error('Access manager is not registered. Make sure src/foundation/providers/AccessServiceProvider.js is in your app providers.');
  }

  if (typeof access.syncDefaults === 'function') {
    console.log('[access] syncing default roles/permissions...');
    await access.syncDefaults();
  }

  const user = await User.query()
    .where('email', User.normalizeEmail ? User.normalizeEmail(email) : String(email).trim().toLowerCase())
    .first();

  if (!user) {
    throw new Error(`No user found for email: ${email}`);
  }

  user
    .set('role', role)
    .set('status', 'active')
    .set('email_verified_at', user.get('email_verified_at') || new Date());

  await user.save();

  if (typeof access.syncRoles === 'function') {
    await access.syncRoles(user, [role], { guard: 'web' });
  }

  console.log({
    ok: true,
    email,
    userId: String(user.get('_id')),
    userRoleField: user.get('role'),
    accessRoleSynced: role,
  });
} finally {
  await app.shutdown?.();
}