'use strict';

import { createFaker, defineSchema, field, FakerSchema } from '../src/index.js';

const faker = createFaker({ seed: 'rawnode-faker-schema-example' });

try {
  const Account = defineSchema('Account', {
    firstName: field.string(({ faker }) => faker.name.firstName()),
    lastName: field.string(({ faker }) => faker.name.lastName()),
    fullName: field.computed(['firstName', 'lastName'], ({ record }) => (
      `${record.firstName} ${record.lastName}`
    )),
    email: field.email(({ faker, record }) => faker.internet.email(record)).unique('accounts:email'),
    age: field.integer({ min: 18, max: 80 }),
  });

  const ApiTicket = FakerSchema.fromJSONSchema('ApiTicket', {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'subject', 'code'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      subject: { type: 'string', 'x-faker': 'lorem.sentence' },
      code: { type: 'string', pattern: '^[A-Z]{3}-\\d{6}$' },
    },
  });

  const account = Account.generate(faker);
  const ticket = ApiTicket.generate(faker);

  console.log(JSON.stringify({
    account,
    accountValid: Account.validate(account).ok,
    ticket,
    ticketValid: ApiTicket.validate(ticket).ok,
  }, null, 2));
} finally {
  faker.close();
}
