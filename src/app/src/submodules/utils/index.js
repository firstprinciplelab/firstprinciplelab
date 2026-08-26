"use strict";

// src/submodules/utils/index.js

// ───────────────────────────────────────────────────────────────
// Flat Barrel: ESM (build-free, zero-dependency)
// ───────────────────────────────────────────────────────────────

import * as bytes from "./bytes.js";
import * as time from "./time.js";
import * as ids from "./ids.js";
import * as json from "./json.js";
import * as headers from "./headers.js";
import * as etag from "./etag.js";
import * as cond from "./cond.js";
import * as range from "./range.js";
import * as cache from "./cache.js";
import * as cors from "./cors.js";
import * as csp from "./csp.js";
import * as cookies from "./cookies.js";
import * as crypto from "./crypto.js";
import * as urlpath from "./urlpath.js";
import * as encoding from "./encoding.js";
import * as stream from "./stream.js";
import * as body from "./body.js";
import * as negotiate from "./negotiate.js"; // wraps MIME submodule
import * as errors from "./errors.js";
import * as limits from "./limits.js";
import * as metrics from "./metrics.js";
import * as timing from "./timing.js";
import * as workers from "./workers.js";
import * as log from "./log.js";
import * as safety from "./safety.js";
import * as h1h2 from "./h1h2.js";
import * as inspect from "./inspect.js";
import * as main from "./main.js";
import * as router from "./router.js";

// ───────────────────────────────────────────────────────────────
// Flat re-exports for compatibility with previous CJS pattern
// ───────────────────────────────────────────────────────────────


export default {
  bytes,
  time,
  ids,
  json,
  headers,
  etag,
  cond,
  range,
  cache,
  cors,
  csp,
  cookies,
  crypto,
  urlpath,
  encoding,
  stream,
  body,
  negotiate,
  errors,
  limits,
  metrics,
  timing,
  workers,
  log,
  safety,
  h1h2,
  inspect,
  main,
  router
};

export {
  bytes,
  time,
  ids,
  json,
  headers,
  etag,
  cond,
  range,
  cache,
  cors,
  csp,
  cookies,
  crypto,
  urlpath,
  encoding,
  stream,
  body,
  negotiate,
  errors,
  limits,
  metrics,
  timing,
  workers,
  log,
  safety,
  h1h2,
  inspect,
  main,
  router
};
