'use strict';

import { hashText, slugify } from '../core/utils.js';

export function dataset(faker, path, required = true) {
  return faker.dataset(path, { required });
}

export function pick(faker, path, fallback = undefined) {
  const values = faker.dataset(path, { required: fallback === undefined });
  if (!Array.isArray(values) || values.length === 0) return fallback;
  return faker.random.choice(values);
}

export function numericPattern(faker, pattern = '#####') {
  return String(pattern).replace(/#/g, () => String(faker.random.int(0, 10)));
}

export function alphaPattern(faker, pattern = '????') {
  return String(pattern)
    .replace(/#/g, () => String(faker.random.int(0, 10)))
    .replace(/\?/g, () => faker.random.string(1, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
}

export function normalizePersonInput(input = {}) {
  if (typeof input === 'string') {
    const parts = input.trim().split(/\s+/);
    return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') || '' };
  }
  return input && typeof input === 'object' ? input : {};
}

export function coherentUsername(person, suffix = '') {
  const base = slugify(`${person.firstName || ''}.${person.lastName || ''}`, '.').replace(/\.+/g, '.');
  return `${base || 'user'}${suffix}`.replace(/^\.|\.$/g, '');
}

export function syntheticId(prefix, value) {
  return `${prefix}_${hashText(value, 18)}`;
}
