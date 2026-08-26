'use strict';

export const REQUIRED_THEME_ROLES = Object.freeze([
  'error',
  'warning',
  'success',
  'info',
  'muted',
  'accent',
]);

function freezeValue(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(freezeValue));
  if (!value || typeof value !== 'object') return value;
  const output = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  for (const [key, item] of Object.entries(value)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    output[key] = freezeValue(item);
  }
  return Object.freeze(output);
}

/**
 * Creates a JSON-safe immutable semantic palette definition. It accepts either
 * a roles object or a complete theme-like object and never mutates the source.
 */
export function createSemanticPalette(definition = {}) {
  const input = definition && typeof definition === 'object' ? definition : {};
  const roles = input.roles && typeof input.roles === 'object' ? input.roles : input;
  return freezeValue({ ...roles });
}

export const DEFAULT_DARK_THEME = Object.freeze({
  name: 'rawnode-dark',
  mode: 'dark',
  roles: Object.freeze({
    error: Object.freeze(['bold', 'red']),
    warning: Object.freeze(['bold', 'yellow']),
    success: Object.freeze(['bold', 'green']),
    info: Object.freeze(['cyan']),
    debug: Object.freeze(['dim', 'magenta']),
    muted: Object.freeze(['dim', 'white']),
    accent: Object.freeze([{ fg: '#7dd3fc' }]),
    link: Object.freeze(['underline', { fg: '#60a5fa' }]),
    code: Object.freeze([{ fg: '#f0abfc' }]),
    heading: Object.freeze(['bold', { fg: '#f8fafc' }]),
  }),
  symbols: Object.freeze({ error: '✖', warning: '▲', success: '✔', info: 'ℹ', debug: '•' }),
});

export const DEFAULT_LIGHT_THEME = Object.freeze({
  name: 'rawnode-light',
  mode: 'light',
  roles: Object.freeze({
    error: Object.freeze(['bold', { fg: '#b91c1c' }]),
    warning: Object.freeze(['bold', { fg: '#92400e' }]),
    success: Object.freeze(['bold', { fg: '#166534' }]),
    info: Object.freeze([{ fg: '#075985' }]),
    debug: Object.freeze(['dim', { fg: '#7e22ce' }]),
    muted: Object.freeze(['dim', { fg: '#475569' }]),
    accent: Object.freeze([{ fg: '#0369a1' }]),
    link: Object.freeze(['underline', { fg: '#1d4ed8' }]),
    code: Object.freeze([{ fg: '#86198f' }]),
    heading: Object.freeze(['bold', { fg: '#0f172a' }]),
  }),
  symbols: DEFAULT_DARK_THEME.symbols,
});
