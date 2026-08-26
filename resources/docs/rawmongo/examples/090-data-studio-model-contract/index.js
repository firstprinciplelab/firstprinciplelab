'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataModelDefinition } from '#rawmongo/studio';

export async function main() {
    class UserDefinition extends DataModelDefinition {
  static id = 'users';
  static model = 'App/Models/User';
  static collection = 'users';
  static fields = Object.freeze({ name: Object.freeze({ type: 'string', required: true }), tenant_id: Object.freeze({ type: 'string', required: true }) });
  static indexes = Object.freeze([{ key: Object.freeze({ tenant_id: 1, name: 1 }), options: Object.freeze({ name: 'tenant_name' }) }]);
  static tenancy = Object.freeze({ enabled: true, required: true, field: 'tenant_id' });
}
const definition = UserDefinition.describe();
assert.equal(definition.id, 'users');
assert.equal(definition.tenancy.required, true);
print('data-studio-model-contract', definition);
  }

  if (isMain(import.meta.url)) await main();
