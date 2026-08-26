'use strict';

const RawNode = globalThis.RawNode;
const root = document.querySelector('[data-rn-component="browser-power-demo"]');
const draft = root?.querySelector('[data-local-draft]');
const preview = root?.querySelector('[data-local-preview]');
const diagnostics = root?.querySelector('[data-browser-diagnostics]');

if (root && RawNode?.Browser) {
  const component = RawNode.Browser.graph.resolve(root)?.id || root;
  draft?.addEventListener('input', async () => {
    await RawNode.setLocalState(component, 'draft', draft.value);
    if (preview) preview.textContent = `Local draft: ${draft.value || 'empty'}`;
  });

  root.querySelector('[data-profile-form]')?.addEventListener('profile:saved', (event) => {
    RawNode.command({ command: 'class.add', target: '[data-profile-form]', payload: { className: 'border-success' } });
    console.info('[RawNode Live v4] profile saved', event.detail);
  });

  const renderDiagnostics = () => {
    if (diagnostics) diagnostics.textContent = JSON.stringify(RawNode.browserStats(), null, 2);
  };
  renderDiagnostics();
  const timer = setInterval(renderDiagnostics, 2_000);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
}
