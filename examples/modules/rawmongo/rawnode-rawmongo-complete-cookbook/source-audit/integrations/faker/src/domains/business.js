'use strict';

import { pick } from './helpers.js';
import { slugify } from '../core/utils.js';

export function createBusinessDomain(faker) {
  const api = {
    companyName() {
      const companies = faker.dataset('companies', { required: false });
      if (Array.isArray(companies) && companies.length && faker.random.boolean(0.45)) return faker.random.choice(companies);
      return `${pick(faker, 'companyAdjectives')} ${pick(faker, 'companyNouns')}`;
    },
    company(options = {}) {
      const name = options.name || api.companyName();
      const domain = options.domain || `${slugify(name).replace(/-/g, '')}.${faker.random.choice(['com', 'io', 'co'])}`;
      return {
        id: options.id || faker.uuid(),
        name,
        domain,
        industry: options.industry || api.industry(),
        department: options.department || api.department(),
        catchPhrase: options.catchPhrase || api.catchPhrase(),
      };
    },
    catchPhrase() {
      return `${faker.random.choice(['Integrating', 'Building', 'Transforming', 'Empowering', 'Scaling'])} ` +
        `${faker.random.choice(['resilient', 'intelligent', 'composable', 'secure', 'real-time'])} ` +
        `${faker.random.choice(['platforms', 'workflows', 'systems', 'experiences', 'infrastructure'])}`;
    },
    jobTitle() { return pick(faker, 'jobTitles'); },
    department() { return pick(faker, 'departments'); },
    industry() { return pick(faker, 'industries'); },
    employee(options = {}) {
      const person = options.person || faker.name.person();
      const company = options.company || api.company();
      return {
        id: options.id || faker.uuid(),
        ...person,
        title: options.title || api.jobTitle(),
        department: options.department || api.department(),
        company,
        email: options.email || faker.internet.email(person, { domain: company.domain }),
        startedAt: options.startedAt || faker.date.past({ years: 8 }),
      };
    },
  };
  return Object.freeze(api);
}

export default createBusinessDomain;
