'use strict';

import { normalizeIndexSpec } from '../migration/schema.js';
import { toJavaScript } from './javascript.js';

export function renderBlueprintStatements(blueprint, options = {}) {
  const variable = options.variable || 'blueprint';
  const indent = options.indent || '  ';
  const lines = [];
  const collectionOptions = blueprint?.collectionOptions || options.collectionOptions || {};

  if (collectionOptions.validator !== undefined) {
    const args = [toJavaScript(collectionOptions.validator, { level: 1 })];
    if (collectionOptions.validationLevel !== undefined || collectionOptions.validationAction !== undefined) {
      args.push(toJavaScript(collectionOptions.validationLevel));
      if (collectionOptions.validationAction !== undefined) args.push(toJavaScript(collectionOptions.validationAction));
    }
    lines.push(`${variable}.validator(${args.join(', ')});`);
  }
  if (collectionOptions.timeseries !== undefined) lines.push(`${variable}.timeSeries(${toJavaScript(collectionOptions.timeseries, { level: 1 })});`);
  if (collectionOptions.capped === true) {
    const args = [toJavaScript(collectionOptions.size)];
    if (collectionOptions.max !== undefined) args.push(toJavaScript(collectionOptions.max));
    lines.push(`${variable}.capped(${args.join(', ')});`);
  }
  if (collectionOptions.clusteredIndex !== undefined) {
    const { key, ...rest } = collectionOptions.clusteredIndex || {};
    lines.push(`${variable}.clusteredIndex(${toJavaScript(key, { level: 1 })}, ${toJavaScript(rest, { level: 1 })});`);
  }
  if (collectionOptions.collation !== undefined) lines.push(`${variable}.collation(${toJavaScript(collectionOptions.collation, { level: 1 })});`);
  if (collectionOptions.changeStreamPreAndPostImages !== undefined) {
    lines.push(`${variable}.changeStreamPreAndPostImages(${toJavaScript(collectionOptions.changeStreamPreAndPostImages?.enabled ?? collectionOptions.changeStreamPreAndPostImages)});`);
  }
  if (collectionOptions.expireAfterSeconds !== undefined) lines.push(`${variable}.expireAfterSeconds(${toJavaScript(collectionOptions.expireAfterSeconds)});`);

  const known = new Set([
    'validator', 'validationLevel', 'validationAction', 'timeseries', 'capped', 'size', 'max',
    'clusteredIndex', 'collation', 'changeStreamPreAndPostImages', 'expireAfterSeconds',
  ]);
  const extras = Object.fromEntries(Object.entries(collectionOptions).filter(([key]) => !known.has(key)));
  if (Object.keys(extras).length) {
    lines.push(`Object.assign(${variable}.collectionOptions, ${toJavaScript(extras, { level: 1 })});`);
  }

  for (const raw of blueprint?.indexes || []) {
    const specification = normalizeIndexSpec(raw);
    lines.push(`${variable}.index(${toJavaScript(specification.key, { level: 1 })}, ${toJavaScript(specification.options, { level: 1 })});`);
  }

  return lines.map((line) => `${indent}${line}`).join('\n');
}

export function renderSchemaResolver() {
  return `function resolveSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const Schema = instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;

  if (!Schema || typeof Schema.create !== 'function') {
    throw new TypeError('RawNode Schema service is required. Construct this migration with Schema or pass it through the migration context.');
  }
  return Schema;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}`;
}
