'use strict';

import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';

export function registerBuiltinFixtures(registry) {
  if (!registry.fixtures.has('tmp')) {
    registry.fixture('tmp', async () => {
      const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-test-'));
      return { value: directory, dispose: () => rm(directory, { recursive: true, force: true }) };
    }, { scope: 'test' });
  }
  if (!registry.fixtures.has('logger')) {
    registry.fixture('logger', ({ test }) => ({
      debug: (...args) => test?.log?.('debug', ...args),
      info: (...args) => test?.log?.('info', ...args),
      warn: (...args) => test?.log?.('warn', ...args),
      error: (...args) => test?.log?.('error', ...args),
    }), { scope: 'test' });
  }
}
