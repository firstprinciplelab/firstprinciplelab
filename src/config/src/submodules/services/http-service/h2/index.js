'use strict';
import http2 from "http2";
import { URL } from "url";
import { once } from "events";

// moved import for http2// moved import for { URL }// moved import for { once }

function H2Pool(logger) {
  this.sessions = new Map();
  this.logger = logger || null;
}

H2Pool.prototype._key = function _key(u) {
  const url = typeof u === 'string' ? new URL(u) : u;
  return url.protocol + '//' + url.hostname + ':' + String(url.port || (url.protocol === 'https:' ? 443 : 80));
};

H2Pool.prototype.getSession = function getSession(urlStr, tls) {
  const key = this._key(urlStr);
  let sess = this.sessions.get(key);
  if (sess && sess.destroyed === false) return sess;

  const url = new URL(urlStr);
  const authority = url.protocol + '//' + url.hostname + (url.port ? (':' + url.port) : '');
  const opts = Object.assign({}, tls || {});
  if (typeof opts.minVersion !== 'string') opts.minVersion = 'TLSv1.3';
  if (typeof opts.rejectUnauthorized !== 'boolean') opts.rejectUnauthorized = true;

  try {
    sess = http2.connect(authority, opts);
  } catch (e) {
    return null;
  }

  sess.setTimeout(0);
  sess.on('error', () => {});
  sess.on('close', () => { this.sessions.delete(key); });
  this.sessions.set(key, sess);
  return sess;
};

H2Pool.prototype.request = async function request(urlStr, options) {
  const session = this.getSession(urlStr, options.tls || {});
  if (session === null) {
    const err = new Error('http2 connect failed');
    err.code = 'EH2CONNECT';
    throw err;
  }
  const url = new URL(urlStr);
  const headers = Object.assign({}, options.headers || {});
  headers[':method'] = options.method || 'GET';
  headers[':path'] = url.pathname + (url.search || '');
  headers[':scheme'] = url.protocol.slice(0, -1);
  headers[':authority'] = url.host;

  const req = session.request(headers, { endStream: options.body ? false : true });
  if (options.connectTimeout && options.connectTimeout > 0) {
    req.setTimeout(options.connectTimeout);
  }
  req.on('error', function () {});

  let wrote = false;
  if (options.body) {
    if (typeof options.body.pipe === 'function') {
      options.body.pipe(req);
    } else {
      req.write(options.body);
      wrote = true;
    }
  }
  if (wrote === true || options.body === undefined || options.body === null) {
    req.end();
  }

  const resHeaders = await once(req, 'response').then(function (args) { return args[0]; });
  const status = resHeaders[':status'] || 0;
  delete resHeaders[':status'];

  return {
    statusCode: status,
    headers: resHeaders,
    stream: req
  };
};

H2Pool.prototype.close = function close() {
  const it = this.sessions.values();
  let item = it.next();
  while (item.done === false) {
    try { item.value.close(); } catch (e) {}
    item = it.next();
  }
  this.sessions.clear();
};

export default { H2Pool };
export  { H2Pool };


