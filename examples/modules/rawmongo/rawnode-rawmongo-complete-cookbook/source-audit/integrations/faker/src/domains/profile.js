'use strict';

export class ProfileBuilder {
  constructor(faker, initial = {}) {
    this.faker = faker;
    this.profile = { ...initial };
  }

  withId(id = undefined) {
    this.profile.id = id || this.faker.uuid();
    return this;
  }

  withName(options = {}) {
    const person = this.faker.name.person(options);
    Object.assign(this.profile, person);
    return this;
  }

  withAddress(options = {}) {
    this.profile.address = this.faker.address.location(options);
    return this;
  }

  withEmail(options = {}) {
    const person = {
      firstName: this.profile.firstName,
      lastName: this.profile.lastName,
      fullName: this.profile.fullName,
    };
    this.profile.email = this.faker.internet.email(person, options);
    return this;
  }

  withUsername(options = {}) {
    this.profile.username = this.faker.internet.username(this.profile, options);
    return this;
  }

  withCompanyDetails(options = {}) {
    this.profile.company = this.faker.business.company(options);
    this.profile.jobTitle = options.jobTitle || this.faker.business.jobTitle();
    this.profile.department = options.department || this.faker.business.department();
    if (options.companyEmail !== false) {
      this.profile.workEmail = this.faker.internet.email(this.profile, { domain: this.profile.company.domain });
    }
    return this;
  }

  withPhone(options = {}) {
    this.profile.phone = this.faker.phone.number(options);
    return this;
  }

  withBirthday(options = {}) {
    const birthday = this.faker.date.birthday(options);
    this.profile.birthday = birthday;
    this.profile.age = this.faker.date.age(birthday, options.reference || this.faker.now());
    return this;
  }

  withBio(options = {}) {
    this.profile.bio = options.bio || this.faker.lorem.paragraph(options.sentences);
    return this;
  }

  withRole(options = {}) {
    this.profile.role = options.role || this.faker.auth.role();
    this.profile.permissions = options.permissions || this.faker.auth.permissions(options);
    return this;
  }

  with(field, value) {
    this.profile[field] = typeof value === 'function' ? value({ faker: this.faker, profile: this.profile }) : value;
    return this;
  }

  tap(callback) {
    callback(this.profile, this.faker);
    return this;
  }

  build(options = {}) {
    const result = { ...this.profile };
    return options.freeze ? Object.freeze(result) : result;
  }
}

export function createProfileDomain(faker) {
  const api = {
    builder(initial = {}) { return new ProfileBuilder(faker, initial); },
    user(options = {}) {
      const builder = api.builder(options.initial)
        .withId(options.id)
        .withName(options.person || options)
        .withEmail(options.emailOptions)
        .withUsername(options.usernameOptions)
        .withPhone(options.phoneOptions)
        .withAddress(options.address || {})
        .withBirthday({ minAge: options.minAge ?? 18, maxAge: options.maxAge ?? 80, reference: options.reference })
        .withBio({ sentences: options.bioSentences });

      if (options.role !== false) builder.withRole({ role: options.role, permissions: options.permissions });
      return { ...builder.build(), synthetic: true };
    },
    customer(options = {}) {
      const user = api.user(options);
      return {
        ...user,
        customerId: options.customerId || `cus_test_${faker.random.string(18)}`,
        segment: options.segment || faker.random.choice(['new', 'active', 'loyal', 'at_risk']),
        lifetimeValue: options.lifetimeValue ?? faker.finance.amount({ min: 0, max: 25_000 }),
        marketingConsent: options.marketingConsent ?? faker.random.boolean(0.65),
      };
    },
    employee(options = {}) {
      const person = options.person || faker.name.person();
      const company = options.company || faker.business.company();
      const user = api.user({ ...options, person, role: options.role || 'user' });
      return {
        ...user,
        employeeId: options.employeeId || `emp_test_${faker.random.string(12)}`,
        company,
        workEmail: options.workEmail || faker.internet.email(person, { domain: company.domain }),
        jobTitle: options.jobTitle || faker.business.jobTitle(),
        department: options.department || faker.business.department(),
        hiredAt: options.hiredAt || faker.date.past({ years: 10 }),
      };
    },
    admin(options = {}) {
      const user = api.user({ ...options, role: 'admin', permissions: options.permissions || faker.dataset('permissions', { required: false }) || [] });
      return { ...user, admin: true };
    },
  };
  return Object.freeze(api);
}

export default createProfileDomain;
