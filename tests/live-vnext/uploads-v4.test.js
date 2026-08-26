'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveUploadManager } from '../../resources/assets/js/live/uploads/LiveUploadManager.js';

test('upload manager validates metadata and never embeds file bytes in Live action payloads', () => {
  const manager = new LiveUploadManager({ maxFiles: 2, maxFileBytes: 16, allowedTypes: ['text/plain'] });
  const file = new Blob(['hello'], { type: 'text/plain' });
  Object.defineProperty(file, 'name', { value: 'hello.txt' });
  const task = manager.create([file], { autoStart: false });
  const snapshot = task.snapshot();
  assert.equal(snapshot.files[0].name, 'hello.txt');
  assert.equal(snapshot.files[0].size, 5);
  assert.equal('bytes' in snapshot.files[0], false);
  const large = new Blob(['x'.repeat(32)], { type: 'text/plain' });
  Object.defineProperty(large, 'name', { value: 'large.txt' });
  assert.throws(() => manager.create([large], { autoStart: false }), /exceeds/);
  manager.close();
});
