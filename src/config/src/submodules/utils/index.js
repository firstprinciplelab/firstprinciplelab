'use strict';
import { createIOQueue } from "./queues.js";
import { safeJoin, isWithinRoot, normalizeExt, resolveWithin, assertSafeName } from "./path.js";
import { readFileUTF8, readJSONStream, atomicWriteFile } from "./io.js";
import { stripJSONC, parseJSON, stringifyStable } from "./json.js";
import { compilePath, get, set, has, listKeys } from "./dotpath.js";
import { deepMerge } from "./merge.js";
import { toInt, toFloat, toBool, toPort, toURL, toDuration, toBytes, isPlainObject, isNonEmptyString, assertKeySafe } from "./types.js";
import { expandRefs, lazy } from "./refs.js";
import { createLRU, memoize } from "./cache.js";
import { now, hrtimeSeconds, stopwatch, time } from "./perf.js";
import { stableHash } from "./stable.js";
import { diff, patch } from "./diff.js";
import { withTimeout, withAbort, debounce, throttle, pQueue } from "./async.js";
import { watchFiles, watchDir } from "./watch.js";
import { mask, redactObject, rateLimitLogger } from "./redact.js";
import { createHooks } from "./hooks.js";
import { err } from "./errors.js";
import { decryptSecret } from "./decrypt-secret.js";
import { substituteEnvVariables } from "./substitute-env-variables.js";
import { deepFreeze } from "./deep-freeze.js";
import { validateConfig } from "./validate-config.js";
import { log } from "./log.js";


// src/submodules/utils/index.js// moved import for { createIOQueue }
// fs/path// moved import for { safeJoin, isWithinRoot, normalizeExt, resolveWithin, assertSafeName }// moved import for { readFileUTF8, readJSONStream, atomicWriteFile }

// json/jsonc// moved import for { stripJSONC, parseJSON, stringifyStable }

// dotpath// moved import for { compilePath, get, set, has, listKeys }

// merge// moved import for { deepMerge }

// coercions/guards// moved import for { toInt, toFloat, toBool, toPort, toURL, toDuration, toBytes, isPlainObject, isNonEmptyString, assertKeySafe }

// refs/computed// moved import for { expandRefs, lazy }

// cache/memo// moved import for { createLRU, memoize }

// timing/perf// moved import for { now, hrtimeSeconds, stopwatch, time }

// hash/diff// moved import for { stableHash }// moved import for { diff, patch }

// async/queues// moved import for { withTimeout, withAbort, debounce, throttle, pQueue }

// watch// moved import for { watchFiles, watchDir }

// redaction/logging// moved import for { mask, redactObject, rateLimitLogger }

// hooks/errors// moved import for { createHooks }// moved import for { err }


// otherrs
// moved import for { decryptSecret }const {deepFreeze}  = require('./deep-freeze')

//const {deepMerge} = require('/deep-merge')
// moved import for { substituteEnvVariables }const {validateConfig} = require('./validate-config')

export default {
  // fs/path
  safeJoin, isWithinRoot, normalizeExt, readFileUTF8, readJSONStream, atomicWriteFile,resolveWithin, assertSafeName,

  // json/jsonc
  stripJSONC, parseJSON, stringifyStable,

  // dotpath
  compilePath, get, set, has, listKeys,

  // merge
  deepMerge,

  // coercions/guards
  toInt, toFloat, toBool, toPort, toURL, toDuration, toBytes,
  isPlainObject, isNonEmptyString, assertKeySafe,

  // refs/computed
  expandRefs, lazy,

  // cache/memo
  createLRU, memoize,

  // timing/perf
  now, hrtimeSeconds, stopwatch, time,

  // hash/diff
  stableHash, diff, patch,

  // async/queues
  withTimeout, withAbort, debounce, throttle, pQueue,

  // watch
  watchFiles,watchDir,

  // queues
  createIOQueue,

  // redaction/logging
  mask, redactObject, rateLimitLogger, log,

  // others
  decryptSecret,deepFreeze,substituteEnvVariables,validateConfig,

  // hooks/errors
  createHooks, err
};


export  {
  // fs/path
  safeJoin, isWithinRoot, normalizeExt, readFileUTF8, readJSONStream, atomicWriteFile,resolveWithin, assertSafeName,

  // json/jsonc
  stripJSONC, parseJSON, stringifyStable,

  // dotpath
  compilePath, get, set, has, listKeys,

  // merge
  deepMerge,

  // coercions/guards
  toInt, toFloat, toBool, toPort, toURL, toDuration, toBytes,
  isPlainObject, isNonEmptyString, assertKeySafe,

  // refs/computed
  expandRefs, lazy,

  // cache/memo
  createLRU, memoize,

  // timing/perf
  now, hrtimeSeconds, stopwatch, time,

  // hash/diff
  stableHash, diff, patch,

  // async/queues
  withTimeout, withAbort, debounce, throttle, pQueue,

  // watch
  watchFiles,watchDir,

  // queues
  createIOQueue,

  // redaction/logging
  mask, redactObject, rateLimitLogger, log,

  // others
  decryptSecret,deepFreeze,substituteEnvVariables,validateConfig,

  // hooks/errors
  createHooks, err
};



