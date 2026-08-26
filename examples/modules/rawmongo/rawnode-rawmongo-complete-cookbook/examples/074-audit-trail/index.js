'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoAuditChain } from '#rawmongo/enterprise';

export async function main() {
    const chain = new RawMongoAuditChain({ secret: Buffer.alloc(32, 7), keyId: 'cookbook-audit', stream: 'articles' });
const sealed = chain.sealBatch([{ _id: 'a1', action: 'created' }, { _id: 'a2', action: 'updated' }]);
assert.equal(chain.verifyChain(sealed), true);
const tampered = structuredClone(sealed);
tampered[1].action = 'deleted';
assert.throws(() => chain.verifyChain(tampered), (error) => error.code === 'RAWMONGO_AUDIT_CHAIN_INVALID');
print('audit-trail', { records: sealed.length, lastHash: sealed.at(-1).integrity.hash, keyId: chain.snapshot().keyId });
chain.close();
  }

  if (isMain(import.meta.url)) await main();
