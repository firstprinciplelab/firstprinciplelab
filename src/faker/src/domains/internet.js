'use strict';

import { isIP } from 'node:net';
import { coherentUsername, normalizePersonInput, pick } from './helpers.js';
import { slugify } from '../core/utils.js';

function sanitizeLocal(value) {
  return slugify(value, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '')
    .slice(0, 64) || 'user';
}

export function createInternetDomain(faker) {
  const api = {
    domainName() { return pick(faker, 'domains'); },
    domainWord() { return api.domainName().split('.')[0]; },
    email(input = {}, options = {}) {
      const person = normalizePersonInput(input);
      const firstName = person.firstName || faker.name.firstName();
      const lastName = person.lastName || faker.name.lastName();
      const domain = options.domain || person.domain || person.company?.domain || api.domainName();
      const local = options.local || sanitizeLocal(`${firstName}.${lastName}`);
      return `${local}@${domain}`.toLowerCase();
    },
    username(input = {}, options = {}) {
      const person = normalizePersonInput(input);
      const firstName = person.firstName || faker.name.firstName();
      const lastName = person.lastName || faker.name.lastName();
      const suffix = options.suffix ?? faker.random.int(10, 10_000);
      return coherentUsername({ firstName, lastName }, suffix);
    },
    displayName(input = {}) {
      const person = normalizePersonInput(input);
      return person.fullName || `${person.firstName || faker.name.firstName()} ${person.lastName || faker.name.lastName()}`;
    },
    url(options = {}) {
      const protocol = options.protocol || pick(faker, 'protocols', 'https');
      const domain = options.domain || api.domainName();
      const path = options.path === false ? '' : `/${slugify(options.path || faker.lorem.words(faker.random.int(1, 4)))}`;
      return `${protocol}://${options.subdomain === false ? '' : `${options.subdomain || 'www'}.`}${domain}${path}`;
    },
    ipv4() { return Array.from({ length: 4 }, () => faker.random.int(0, 256)).join('.'); },
    ip() { return api.ipv4(); },
    ipv6() { return Array.from({ length: 8 }, () => faker.random.int(0, 65_536).toString(16)).join(':'); },
    isIp(value) { return isIP(value) !== 0; },
    mac(separator = ':') {
      return Array.from({ length: 6 }, () => faker.random.int(0, 256).toString(16).padStart(2, '0')).join(separator);
    },
    userAgent() { return pick(faker, 'userAgents'); },
    socialHandle(input = {}) { return `@${api.username(input, { suffix: faker.random.int(1, 999) })}`; },
    password(options = {}) {
      const length = options.length ?? 20;
      const chars = options.characters || 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
      return faker.random.string(length, chars);
    },
    slug(value = undefined) { return slugify(value || faker.lorem.words(3)); },
  };
  return Object.freeze(api);
}

export default createInternetDomain;
