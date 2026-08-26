(() => {
  const runtime = window.RawNode?.sdspa;
  const diagnostics = runtime?.diagnostics?.() || null;
  const latest = diagnostics?.traces?.at?.(-1) || null;

  const result = {
    runtimeVersion: runtime?.version || null,
    started: runtime?.started ?? null,
    registeredModules: diagnostics?.registeredModules || [],
    mountedModules: diagnostics?.mountedModules || [],
    modulesRequired: runtime?.config?.lifecycle?.modulesRequired ?? null,
    declaredModules:
      document.querySelector('#app')?.dataset?.rnPageModules || '',
    docsRuntimeVersion: window.__rawnodeDocs?.version || null,
    layoutKey: document.documentElement.dataset.rnLayoutKey || '',
    shellBuild: document.documentElement.dataset.rnDocsShellBuild || '',
    latestStatus: latest?.status || null,
    latestErrorCode: latest?.error?.code || null,
    latestErrorMessage: latest?.error?.message || null,
  };

  console.table(result);
  if (!result.registeredModules.includes('docs')) {
    console.error(
      '[RawNode Docs] The required SDSPA page module "docs" is not registered. ' +
      'With lifecycle.modulesRequired=true this causes SDSPA_PAGE_MODULE_MISSING, ' +
      'then fallbackReload calls location.assign().',
    );
  }
  return result;
})();
