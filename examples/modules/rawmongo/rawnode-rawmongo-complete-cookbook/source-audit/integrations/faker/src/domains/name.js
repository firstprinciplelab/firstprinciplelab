'use strict';

import { pick } from './helpers.js';

export function createNameDomain(faker) {
  const api = {
    firstName() { return pick(faker, 'names.firstNames'); },
    lastName() { return pick(faker, 'names.lastNames'); },
    fullName(options = {}) {
      const firstName = options.firstName || api.firstName();
      const lastName = options.lastName || api.lastName();
      const prefix = options.prefix ? `${options.prefix} ` : '';
      const suffix = options.suffix ? ` ${options.suffix}` : '';
      return `${prefix}${firstName} ${lastName}${suffix}`.trim();
    },
    initials(options = {}) {
      const full = typeof options === 'string' ? options : (options.name || api.fullName(options));
      return full.split(/\s+/).filter(Boolean).map((part) => part[0]?.toUpperCase()).join('');
    },
    nickname() { return pick(faker, 'nicknames', api.firstName()); },
    prefix() { return faker.random.choice(['Dr.', 'Mx.', 'Prof.', 'Mr.', 'Ms.']); },
    suffix() { return faker.random.choice(['Jr.', 'Sr.', 'II', 'III', 'PhD']); },
    person(options = {}) {
      const firstName = options.firstName || api.firstName();
      const lastName = options.lastName || api.lastName();
      return {
        firstName,
        lastName,
        fullName: api.fullName({ firstName, lastName }),
        initials: api.initials({ name: `${firstName} ${lastName}` }),
        nickname: options.nickname || api.nickname(),
      };
    },
  };
  return Object.freeze(api);
}

export default createNameDomain;
