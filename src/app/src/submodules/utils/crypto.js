import { createHash, createHmac, timingSafeEqual } from "crypto";
import { pipeline } from "stream";
import { promisify } from "util";

"use strict";// moved import for { createHash, createHmac, timingSafeEqual }// moved import for { pipeline }// moved import for { promisify }
const pl = promisify(pipeline);

function sha256(data) { return createHash("sha256").update(data).digest("hex"); }
function sha1(data) { return createHash("sha1").update(data).digest("hex"); }
function hmac256(key, data) { return createHmac("sha256", key).update(data).digest("hex"); }
async function sha256Stream(readable) {
  const h = createHash("sha256");
  await pl(readable, h);
  return h.digest("hex");
}

export default { sha1, sha256, hmac256, timingSafeEqual, sha256Stream };
export { sha1, sha256, hmac256, timingSafeEqual, sha256Stream };
