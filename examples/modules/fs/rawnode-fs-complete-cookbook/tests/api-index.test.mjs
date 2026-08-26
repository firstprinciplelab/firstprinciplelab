import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RNFS, RawNodeStorageManager, RawNodeStorageDisk, RawNodeTenantStorageManager } from '#fs';

function methods(Class) {
  return Object.getOwnPropertyNames(Class.prototype).filter((name) => name !== 'constructor' && !name.startsWith('_'));
}

test('every current engine, manager, disk, and tenant method has an example mapping', async () => {
  const source = await readFile('docs/API_TO_EXAMPLE_INDEX.md', 'utf8');
  for (const [name, Class] of Object.entries({ RNFS, RawNodeStorageManager, RawNodeStorageDisk, RawNodeTenantStorageManager })) {
    for (const method of methods(Class)) assert.ok(source.includes(`\`${method}\``) || source.includes(`\`${method} /`), `${name}.${method} is not indexed`);
  }
});
