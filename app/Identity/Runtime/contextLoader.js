'use strict';

import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export async function loadInstitutionalContext({ modulePath = process.env.FPL_IDENTITY_CONTEXT_MODULE || '' } = {}) {
  if (!modulePath) return {};
  const absolute = resolve(process.cwd(), modulePath);
  const module = await import(pathToFileURL(absolute).href);
  const value = module.default ?? module.context ?? module;
  return typeof value === 'function' ? await value() : value;
}
