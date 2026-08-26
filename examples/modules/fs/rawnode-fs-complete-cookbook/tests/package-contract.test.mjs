import test from 'node:test';
import assert from 'node:assert/strict';
import fsDefault, { createRNFS, HttpReadOnlyDriver, HttpReadonlyDriver, RNFSServiceProvider, FileSystemServiceProvider } from '#fs';

test('root package aliases resolve one portable implementation', () => {
  assert.equal(typeof fsDefault, 'function');
  assert.equal(typeof createRNFS, 'function');
  assert.equal(RNFSServiceProvider, FileSystemServiceProvider);
  assert.equal(HttpReadOnlyDriver, HttpReadonlyDriver);
});
