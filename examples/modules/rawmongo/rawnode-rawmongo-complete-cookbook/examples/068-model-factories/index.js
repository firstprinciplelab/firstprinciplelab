'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model, ModelFactory } from '#rawmongo/orm';

class FactoryUser extends Model {
  static collectionName = 'factory_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
    active: Object.freeze({ type: Boolean, default: true }),
  });
  static fillable = Object.freeze(['name', 'email', 'active']);
}

export async function main() {
  return withMemory(async (client) => {
    FactoryUser.setClient(client);
    FactoryUser.setDatabase('rawmongo_cookbook');
    let sequence = 0;
    const factory = new ModelFactory(
      FactoryUser,
      ({ index }) => ({
        name: `User ${index}`,
        email: `user-${++sequence}@example.test`,
        active: true,
      }),
    );
    factory
      .state({ active: false })
      .count(3)
      .afterMaking((record) => { record.set('made', true); })
      .afterCreating((record) => { record.set('created', true); });

    const made = await factory.make();
    const created = await factory.create();
    assert.equal(made.length, 3);
    assert.equal(made.every((record) => record.get('made') === true && record.get('active') === false), true);
    assert.equal(created.every((record) => record.isNew === false && record.get('created') === true), true);
    print('model-factories', {
      made: made.map((record) => record.toObject()),
      created: created.map((record) => record.toObject()),
    });
  });
}

if (isMain(import.meta.url)) await main();
