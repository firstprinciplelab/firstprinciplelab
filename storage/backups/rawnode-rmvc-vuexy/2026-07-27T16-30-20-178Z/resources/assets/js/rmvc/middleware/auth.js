'use strict';

export function requireUser(store) {
  return async (req, _res, next) => {
    if (!store.get('user')) {
      const redirect = encodeURIComponent(req?.urlObject?.pathname || location.pathname);
      location.assign(`/login?redirect=${redirect}`);
      return false;
    }
    return next();
  };
}

export function requireRole(store, ...roles) {
  const expected = new Set(roles.flat(Infinity).map(String));
  return async (_req, res, next) => {
    const user = store.get('user');
    const actual = new Set((user?.roles || []).map(String));
    if (![...expected].some((role) => actual.has(role))) {
      return res.status(403).json({
        ok: false,
        error: {
          code: 'RMVC_FORBIDDEN',
          message: 'You do not have permission to open this route.',
        },
      });
    }
    return next();
  };
}
