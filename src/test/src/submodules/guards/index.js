'use strict';

function guardNonBlocking() {
  const fs = require('node:fs');
  const syncs = ['readFileSync','writeFileSync','appendFileSync','readdirSync','statSync','lstatSync','mkdirSync','rmdirSync','rmSync','copyFileSync','renameSync','existsSync','mkdtempSync'];
  for (const k of syncs) {
    if (typeof fs[k] === 'function') {
      const orig = fs[k];
      fs[k] = function guardedSyncFs() {
        const err = new Error(`strictNonBlocking: Synchronous fs.${k} is disallowed in tests`);
        err.code = 'RNT_NONBLOCKING';
        throw err;
      };
      fs[k].__wrapped = true;
    }
  }
}

module.exports = { guardNonBlocking };
