'use strict';

// resources/assets/js/app/components/index.js
import { bootReactiveComponents, reactiveComponents } from '#reactive/component/client';

export async function registerComponents() {
  await bootReactiveComponents({ root: document, observe: true });
  return reactiveComponents;
}
