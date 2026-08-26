'use strict';

export function encodeStripeForm(value) {
  const pairs = [];
  for (const key of Object.keys(value || {}).sort()) append(pairs, key, value[key]);
  return pairs.map(([key, item]) => `${encodeURIComponent(key)}=${encodeURIComponent(item)}`).join('&');
}

function append(pairs, key, value) {
  if (value === undefined || value === null) return;
  if (value instanceof Date) {
    pairs.push([key, Math.floor(value.getTime() / 1_000)]);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => append(pairs, `${key}[${index}]`, item));
    return;
  }
  if (typeof value === 'object') {
    for (const child of Object.keys(value).sort()) append(pairs, `${key}[${child}]`, value[child]);
    return;
  }
  pairs.push([key, typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value)]);
}
