'use strict';

import path from 'node:path';

import {
  readJson,
  resolveInside,
  stableStringify,
  writeAtomic,
} from '../support/index.js';

export class ViewStudioSnapshotManager {
  constructor(options = {}) {
    this.root =
      path.resolve(
        options.root
        || process.cwd(),
      );

    this.directory =
      resolveInside(
        this.root,
        options.directory
        || 'storage/framework/view-studio/snapshots',
        'View Studio snapshot directory',
      );
  }

  file(id) {
    return resolveInside(
      this.directory,
      `${String(id)
        .replace(
          /[^A-Za-z0-9_.-]+/g,
          '-',
        )}.json`,
      'View Studio snapshot',
    );
  }

  async compare(
    id,
    value,
  ) {
    const expected =
      await readJson(
        this.file(id),
        null,
      );

    return {
      ok:
        expected !== null
        && stableStringify(expected)
          === stableStringify(value),
      expected,
      actual:
        value,
      missing:
        expected === null,
    };
  }

  async update(
    id,
    value,
  ) {
    await writeAtomic(
      this.file(id),
      `${stableStringify(value, 2)}\n`,
      {
        mode: 0o600,
      },
    );

    return {
      ok: true,
      id,
      path:
        this.file(id),
    };
  }
}

export default ViewStudioSnapshotManager;
