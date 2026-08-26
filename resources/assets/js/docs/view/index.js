'use strict';

import { mountViewDocsPage, unmountViewDocsPage } from './page.js';

export async function mount(root, context = {}) {
  return mountViewDocsPage(root, context);
}

export async function unmount(root, context = {}) {
  return unmountViewDocsPage(root, context);
}

export default { mount, unmount };
