import utils from "../utils/index.js";

"use strict";

// Express-style middleware adapters built on @rawnode-http/utils// moved import for utils
const { body, cookies, cors, cond, log } = utils;

function logger({ logger = log.create({}) } = {}) {
  return (req, res, next) => {
    const t0 = process.hrtime.bigint();
    res.on("finish", () => {
      const durMs = Number(process.hrtime.bigint() - t0) / 1e6;
      logger.info("http", {
        method: req.method,
        url: req.url,
        status: res.statusCode,
        durMs: +durMs.toFixed(2),
        httpVersion: req.httpVersion,
        contentLength: res.getHeader && res.getHeader("Content-Length") || null,
      });
    });
    next();
  };
}

function jsonParser(opts = {}) {
  return async (req, res, next) => {
    try { req.body = await body.json(req, opts); next(); }
    catch (err) { next(err); }
  };
}

function urlencodedParser(opts = {}) {
  return async (req, res, next) => {
    try { req.body = await body.form(req, opts); next(); }
    catch (err) { next(err); }
  };
}

function cookieParser(secret) {
  return (req, _res, next) => {
    const parsed = cookies.parse(req.headers.cookie);
    req.cookies = parsed;
    if (secret) {
      const signed = {};
      for (const k in parsed) {
        const v = parsed[k];
        const res = cookies.verify(k, v, secret);
        if (res.valid) signed[k] = res.value;
      }
      req.signedCookies = signed;
    }
    next();
  };
}

function simpleCors(options = {}) {
  return (req, res, next) => {
    const r = cors.build(req, options);
    for (const k in r.headers) res.setHeader(k, r.headers[k]);
    if (r.status && req.method === "OPTIONS") { res.statusCode = r.status; return res.end(); }
    next();
  };
}

// Conditional GET wrapper: provide static strings or per-request fns
function conditionalGet({ etag, lastModified } = {}) {
  return (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    try {
      const tag = typeof etag === "function" ? etag(req, res) : etag;
      const lm  = typeof lastModified === "function" ? lastModified(req, res) : lastModified;
      if (tag) res.setHeader("ETag", tag);
      if (lm)  res.setHeader("Last-Modified", new Date(lm).toUTCString());
      if (cond.isFresh(req.headers, { etag: tag, lastModified: lm })) { res.statusCode = 304; return res.end(); }
    } catch (_) { /* fall through */ }
    next();
  };
}

export default { logger, jsonParser, urlencodedParser, cookieParser, simpleCors, conditionalGet };
export const default = module.exports;
