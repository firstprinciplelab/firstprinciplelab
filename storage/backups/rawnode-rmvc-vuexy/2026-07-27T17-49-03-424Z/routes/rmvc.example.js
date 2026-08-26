'use strict';

/**
 * Register the server-rendered fallback shell for direct visits and refreshes.
 * Call this from your server routes/web.js with the RawNode HTTP Router facade.
 */
export function registerRmvcShellRoutes(Router) {
  const shell = async (_req, res) => res.render('rmvc.index', {
    theme: 'dark',
    year: new Date().getFullYear(),

    // `memory` makes the downloadable example self-contained.
    // Use `http` after implementing /api/rmvc/projects.
    rmvcApiMode: process.env.RMVC_API_MODE || 'memory',
    rmvcRealtime: process.env.RMVC_REALTIME === 'true',
  });

  Router.get('/rmvc', shell);
  Router.get('/rmvc/*path', shell);

  return Router;
}

export default registerRmvcShellRoutes;
