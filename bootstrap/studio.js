'use strict';

import { bootFirstPrincipleLabStudio } from '../app/Studio/Runtime/StudioRuntime.js';
import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

export default async function bootStudio(options = {}) {
  const studio = await bootFirstPrincipleLabStudio(options);
  const files = await bootFirstPrincipleLabFiles({
    ...options,
    studio,
    institutional: options.institutional || studio.institutional,
    database: options.database || studio.database,
  });
  return Object.freeze({ ...studio, files });
}
