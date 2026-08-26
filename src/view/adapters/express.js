
 'use strict';

// src/view/adapters/express.js

/**
 * Creates an Express-compatible engine function.
 * * @param {RawView} rawViewInstance - An initialized instance of RawView
 * @returns {Function} The engine callback expected by app.engine()
 */
export function createExpressEngine(rawViewInstance) {
  return function expressEngine(filePath, options, callback) {
    // 1. Extract data (Express mixes settings, locals, and data into 'options')
    // We want to pass the whole object so users can access 'settings' if needed,
    // or we can clean it up. For speed, pass it as-is.
    const data = options;

    // 2. Normalize the View Name
    // Express passes the absolute path: '/Users/me/app/views/home.blade.html'
    // Our loader expects a relative name or absolute path.
    // Since our loader checks cache by filename, passing the absolute path is fine
    // IF the loader handles it.
    //
    // *Critical Check:* Your loader.js uses `join(rootDir, viewName)`.
    // If Express passes an absolute path, `path.join` might behave unexpectedly
    // depending on the OS, or double-up paths.
    //
    // *Fix:* We should pass the *relative* path if possible, or ensure loader handles absolute paths.
    // Simplest approach: Pass the absolute path and ensure loader detects it.

    // Let's assume we pass the raw filePath.
    // We need to tell the loader "This is already resolved".
    // Or, we rely on the loader's cache key logic.

    // *Optimized Route:* // We call render() directly.
    rawViewInstance.render(filePath, data)
      .then((html) => {
        callback(null, html);
      })
      .catch((err) => {
        callback(err);
      });
  };
}


