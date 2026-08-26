'use strict';

import querystring from 'node:querystring';

export function fastParseUrl(url) {
  const value = url || '/';
  const hash = value.indexOf('#');
  const withoutHash = hash === -1 ? value : value.slice(0, hash);
  const queryIndex = withoutHash.indexOf('?');
  if (queryIndex === -1) return { path: withoutHash || '/', rawQuery: '', query: null };
  return {
    path: withoutHash.slice(0, queryIndex) || '/',
    rawQuery: withoutHash.slice(queryIndex + 1),
    query: null,
  };
}

export function parseQuery(rawQuery, options = {}) {
  if (!rawQuery) return Object.create(null);
  const maxKeys = Number.isFinite(Number(options.maxKeys)) ? Math.max(0, Number(options.maxKeys)) : 1_000;
  return querystring.parse(rawQuery, options.sep || '&', options.eq || '=', {
    decodeURIComponent: options.decodeURIComponent,
    maxKeys,
  });
}
