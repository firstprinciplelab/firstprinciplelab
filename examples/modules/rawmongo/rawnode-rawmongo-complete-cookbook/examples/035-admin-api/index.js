'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Admin, Db } from '#rawmongo/driver';

export async function main() {
    assert.equal(typeof Admin.prototype.ping, "function");
assert.equal(typeof Admin.prototype.serverStatus, "function");
assert.equal(typeof Admin.prototype.replSetGetStatus, "function");
assert.equal(typeof Db.prototype.listCommands, "function");
print("admin-api", { admin: ['ping', 'serverStatus', 'replSetGetStatus', 'listDatabases'], db: ['listCommands', 'stats', 'getProfilingStatus'] });
  }

  if (isMain(import.meta.url)) await main();
