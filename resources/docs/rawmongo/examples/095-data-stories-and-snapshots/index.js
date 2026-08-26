'use strict';

import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assert, isMain, print } from '../_shared.mjs';
import { DataStoryDefinition, DataSnapshotManager } from '#rawmongo/studio';

class Story extends DataStoryDefinition {
  static id = 'users.default';
  static subject = 'users';
  static story = 'default';
  static data = Object.freeze({ users: [{ id: 'u1', name: 'Ada' }] });
  static expected = Object.freeze({ count: 1 });
}

export async function main() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawmongo-snapshot-'));
  try {
    const definition = Story.describe();
    const manager = new DataSnapshotManager({ root, path: 'snapshots' });
    const result = await manager.compare(
      definition.subject,
      definition.story,
      { definition, output: definition.data },
      { update: true },
    );
    assert.equal(result.ok, true);
    assert.equal(result.updated, true);
    print('data-stories-and-snapshots', { definition, snapshot: result });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) await main();
