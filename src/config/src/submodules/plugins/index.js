'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

export default {
  Snapshot: require('./snapshot-plugin'),
  FsWatchFilePollingStrategy: require('./fs-watch-file-polling-strategy-plugin')
};


