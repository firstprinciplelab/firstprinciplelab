'use strict';

import { createDocsPageModule } from './page-module.js';
import { docsDiagnostics } from './diagnostics.js';
import { createDocsLocalState } from './local-state.js';
import { vuexyDocsAdapter } from './vuexy-adapter.js';

const RawNode = (globalThis.RawNode = globalThis.RawNode || {});
const MODULE_NAME = 'docs';
const diagnostics = docsDiagnostics();
const state = createDocsLocalState();
const vuexy = vuexyDocsAdapter({ diagnostics, state });
const pageModule = createDocsPageModule({ diagnostics, state, vuexy });

vuexy.bootShell();

if (RawNode.sdspa?.registerPageModule) {
  RawNode.sdspa.registerPageModule(MODULE_NAME, pageModule);
} else {
  RawNode.__pendingSdspaInitializers = Array.isArray(RawNode.__pendingSdspaInitializers)
    ? RawNode.__pendingSdspaInitializers
    : [];
  const alreadyQueued = RawNode.__pendingSdspaInitializers.some((entry) => Array.isArray(entry) && entry[0] === MODULE_NAME);
  if (!alreadyQueued) RawNode.__pendingSdspaInitializers.push([MODULE_NAME, pageModule]);
}

RawNode.docs = Object.freeze({
  version: 1,
  pageModule,
  vuexy,
  state,
  diagnostics: () => diagnostics.snapshot(),
  stop: async () => { await pageModule.stop?.(); vuexy.stop(); state.dispose(); },
});

document.addEventListener('rawnode:sdspa:navigation:start', () => {
  document.querySelector('#rn-sdspa-progress')?.classList.add('is-active');
});
for (const name of ['rawnode:sdspa:page:ready', 'rawnode:sdspa:error']) {
  document.addEventListener(name, () => {
    const progress = document.querySelector('#rn-sdspa-progress');
    progress?.classList.remove('is-active');
    progress?.classList.add('is-complete');
    setTimeout(() => progress?.classList.remove('is-complete'), 250);
  });
}

export { pageModule, vuexy, state, diagnostics };
export default pageModule;
