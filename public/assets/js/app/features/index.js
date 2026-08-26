'use strict';

// resources/assets/js/app/features/index.js
const loaders = new Map();

export function defineFeature(name, loader) {
  if (loaders.has(name)) throw new Error(`Frontend feature already registered: ${name}`);
  loaders.set(name, loader);
}

export async function registerFeatures(context = {}) {
  for (const [name, loader] of loaders) {
    const feature = await loader();
    await feature?.register?.({ ...context, name });
  }
}
