'use strict';

import { Hash } from './Hash.js';

let defaultRuntime = null;
let coreRuntime = null;

export function setDefaultHashRuntime(runtime) {
  defaultRuntime = runtime || null;
  return defaultRuntime;
}

export function getDefaultHashRuntime() {
  if (!defaultRuntime) defaultRuntime = new Hash({ profile: 'focused-v1', canonicalVersion: 'focused-v1' });
  return defaultRuntime;
}

export function peekDefaultHashRuntime() { return defaultRuntime; }

export function setCoreHashRuntime(runtime) {
  coreRuntime = runtime || null;
  return coreRuntime;
}

export function getCoreHashRuntime() {
  if (!coreRuntime) coreRuntime = new Hash({ profile: 'core-v1', canonicalVersion: 'core-v1' });
  return coreRuntime;
}

export function peekCoreHashRuntime() { return coreRuntime; }

// Historical aliases used by earlier integration drafts.
export const setDefaultHashInstance = setDefaultHashRuntime;
export const getDefaultHashInstance = getDefaultHashRuntime;
export const peekDefaultHashInstance = peekDefaultHashRuntime;

export async function disposeDefaultHashRuntimes(options = {}) {
  const values = Array.from(new Set([defaultRuntime, coreRuntime].filter(Boolean)));
  defaultRuntime = null;
  coreRuntime = null;
  await Promise.allSettled(values.map((runtime) => runtime.dispose?.(options)));
}
