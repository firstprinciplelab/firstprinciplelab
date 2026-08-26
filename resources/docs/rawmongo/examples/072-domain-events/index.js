'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DomainEvent } from '#rawmongo/orm';

export async function main() {
    const event = new DomainEvent('article.published', { articleId: 'a1' }, { aggregateType: 'Article', aggregateId: 'a1', tenantId: 'tenant-a' });
const serialized = event.toJSON();
assert.equal(serialized.name, 'article.published');
assert.equal(serialized.aggregateId, 'a1');
print('domain-events', serialized);
  }

  if (isMain(import.meta.url)) await main();
