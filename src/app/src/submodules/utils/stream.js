import encoding from "./encoding.js";
import { pipeline } from "stream";
import { promisify } from "util";

"use strict";// moved import for { pipeline }// moved import for { promisify }
const pl = promisify(pipeline);// moved import for encoding

function pipelinePromise(...args) { return pl(...args); }

async function sendStream(res, readable, { encode=null, type=null, headers=null } = {}) {
  if (headers) for (const k of Object.keys(headers)) res.setHeader(k, headers[k]);
  if (type && !res.getHeader("Content-Type")) res.setHeader("Content-Type", type);
  // Never preset Content-Length when encoding
  if (encode === "br") {
    res.removeHeader("Content-Length");
    res.setHeader("Content-Encoding", "br");
    await pl(readable, encoding.brotliStream(), res);
  } else if (encode === "gzip") {
    res.removeHeader("Content-Length");
    res.setHeader("Content-Encoding", "gzip");
    await pl(readable, encoding.gzipStream(), res);
  } else {
    await pl(readable, res);
  }
}

function drain(stream) {
  if (stream.write("")) return Promise.resolve();
  return new Promise((resolve) => stream.once("drain", resolve));
}

function cork(res, fn) {
  if (typeof res.cork === "function") {
    res.cork(); try { fn(); } finally { res.uncork(); }
  } else fn();
}

export default { pipelinePromise, sendStream, drain, cork };
export  { pipelinePromise, sendStream, drain, cork };
