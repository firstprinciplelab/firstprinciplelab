// RawNode Browser Import Guard
(function () {
  const originalImport = window.import;

  // Guard dynamic imports
  window.import = function (specifier) {
    if (typeof specifier === "string" && specifier.startsWith("/src/")) {
      throw new Error(
        "[RawNode] ❌ Browser attempted to import from /src/. " +
        "Move this module to resources/assets/js."
      );
    }
    return originalImport(specifier);
  };
})();
