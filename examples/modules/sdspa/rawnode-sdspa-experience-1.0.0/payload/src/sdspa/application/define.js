'use strict';

import { SdspaApplicationDefinition } from './SdspaApplicationDefinition.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';

export function defineSdspaApplication(value = {}) {
  return SdspaApplicationDefinition.from(value);
}

export function defineSdspaShell(value = {}) {
  return SdspaShellDefinition.from(value);
}

export function defineSdspaPage(value = {}) {
  return SdspaPageDefinition.from(value);
}

export const defineApplication = defineSdspaApplication;
export const defineShell = defineSdspaShell;
export const defineLayout = defineSdspaShell;
export const definePage = defineSdspaPage;
