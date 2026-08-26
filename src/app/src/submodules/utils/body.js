"use strict";
import { parseByteSize } from "./bytes.js";
import { parseDuration }from "./time.js";
import mime from "../mime-types/index.js"; // single source of truth :contentReference[oaicite:2]{index=2}
import {safeJsonParse} from "./json.js";

function _charsetFrom(contentType) {
  if (!contentType) return null;
  // Prefer explicit charset; else defaults via MIME module
  const m = /;\s*charset=([^;]+)/i.exec(String(contentType));
  if (m) return m[1].trim().toLowerCase();
  return mime.charset(String(contentType)) || null;
}

async function _readToBuffer(req, { limit="1mb", timeout="30s" } = {}) {
  const max = parseByteSize(limit) ?? 1048576;
  const to = parseDuration(timeout) ?? 30000;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error("Body timeout"));
      req.destroy();
    }, to);
    req.on("data", (c) => {
      size += c.length;
      if (size > max) {
        clearTimeout(timer);
        done = true;
        reject(new Error("Body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => { if (done) return; clearTimeout(timer); done = true; resolve(Buffer.concat(chunks)); });
    req.on("error", (e) => { if (done) return; clearTimeout(timer); done = true; reject(e); });
  });
}

async function buffer(req, opts) {
  return _readToBuffer(req, opts);
}
async function text(req, opts={}) {
  const buf = await _readToBuffer(req, opts);
  const ct = req.headers["content-type"];
  const cs = _charsetFrom(ct) || "utf-8";
  return buf.toString(cs);
}
async function json(req, { tolerant=false, default: def=null, ...rest } = {}) {
  const s = await text(req, rest);
  // tolerant parse borrowed from utils/json
  let out;
  try { out = JSON.parse(s); } catch {
    if (!tolerant) throw new Error("Invalid JSON");
    out = safeJsonParse(s, { tolerant:true, defaultValue:def });
  }
  return out == null ? def : out;
}
async function form(req, opts={}) {
  const s = await text(req, opts);
  const out = {};
  if (!s) return out;
  const pairs = s.split("&");
  for (let i=0;i<pairs.length;i++) {
    const kv = pairs[i];
    const eq = kv.indexOf("=");
    const k = decodeURIComponent(eq===-1 ? kv : kv.slice(0,eq).replace(/\+/g," "));
    const v = decodeURIComponent(eq===-1 ? "" : kv.slice(eq+1).replace(/\+/g," "));
    if (out[k] == null) out[k] = v;
    else if (Array.isArray(out[k])) out[k].push(v);
    else out[k] = [out[k], v];
  }
  return out;
}

export default { buffer, text, json, form };
export { buffer, text, json, form };
