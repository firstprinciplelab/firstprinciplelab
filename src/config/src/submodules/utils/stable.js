'use strict';
import crypto from "crypto";
import { stringifyStable } from "./json.js";

// moved import for crypto// moved import for { stringifyStable }

function stableHash(objOrString, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const algo = options.algo || 'sha256';
  const h = crypto.createHash(algo);
  if (typeof objOrString === 'string' || Buffer.isBuffer(objOrString) === true) {
    h.update(objOrString);
  } else {
    h.update(stringifyStable(objOrString));
  }
  return h.digest('hex');
}

export default { stableHash };
export  { stableHash };


