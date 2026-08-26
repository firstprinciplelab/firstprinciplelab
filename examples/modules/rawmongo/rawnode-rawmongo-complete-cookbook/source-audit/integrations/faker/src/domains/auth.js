'use strict';

import { pick, syntheticId } from './helpers.js';

export function createAuthDomain(faker) {
  const api = {
    role() { return pick(faker, 'roles', 'user'); },
    permissions(options = {}) {
      const all = faker.dataset('permissions', { required: false }) || [];
      const count = Math.min(all.length, options.count ?? faker.random.int(1, Math.max(2, Math.min(5, all.length + 1))));
      return faker.random.sample(all, count);
    },
    user(options = {}) {
      const person = options.person || faker.name.person();
      const role = options.role || api.role();
      return {
        id: options.id || syntheticId('usr_test', faker.uuid()),
        ...person,
        email: options.email || faker.internet.email(person),
        username: options.username || faker.internet.username(person),
        role,
        permissions: options.permissions || api.permissions({ count: role === 'admin' ? 6 : undefined }),
        verified: options.verified ?? faker.random.boolean(0.85),
        createdAt: options.createdAt || faker.date.past({ years: 5 }),
        synthetic: true,
      };
    },
    session(options = {}) {
      const user = options.user || api.user();
      const createdAt = options.createdAt || faker.date.recent(2);
      const expiresAt = options.expiresAt || new Date(createdAt.getTime() + (options.ttlMs ?? 86_400_000));
      return {
        id: options.id || syntheticId('ses_test', faker.uuid()),
        userId: user.id,
        token: options.token || `rn_test_${faker.random.token(24)}`,
        ip: options.ip || faker.internet.ipv4(),
        userAgent: options.userAgent || faker.internet.userAgent(),
        createdAt,
        expiresAt,
        synthetic: true,
      };
    },
    apiToken(options = {}) {
      return {
        id: options.id || syntheticId('tok_test', faker.uuid()),
        name: options.name || `${faker.name.firstName()} test token`,
        token: options.token || `rn_pat_test_${faker.random.token(24)}`,
        abilities: options.abilities || api.permissions(),
        expiresAt: options.expiresAt || faker.date.future({ years: 1 }),
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createAuthDomain;
