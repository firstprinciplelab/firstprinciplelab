'use strict';
const RawNode = globalThis.RawNode;
const diagnosticsButton = document.querySelector('[data-enterprise-browser-diagnostics]');
if (diagnosticsButton && RawNode?.browserStats) {
  const handler = () => console.table(RawNode.browserStats());
  diagnosticsButton.addEventListener('click', handler);
  document.addEventListener('raw:before-navigate', () => diagnosticsButton.removeEventListener('click', handler), { once: true });
}
