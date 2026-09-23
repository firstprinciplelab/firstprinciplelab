'use strict';

import { getFileRuntime } from '../app/Files/Runtime/FileRuntime.js';

export default async function fileCommissioningContext() {
  const files = await getFileRuntime();
  return Object.freeze({
    app: files.institutional?.app || files.studio?.app || null,
    database: files.database || null,
    files,
    fileRuntime: files,
    repository: files.repository,
    store: files.store,
    scanners: files.scanners,
    logger: files.institutional?.logger || console,
  });
}
