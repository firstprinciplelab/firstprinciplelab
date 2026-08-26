'use strict';

export class TrustedProxyMiddleware {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.trust = compileTrust(options.trust || options.proxies || []);
  }

  handle(req, _res, next) {
    const socketIp = req?.raw?.socket?.remoteAddress || req?.socket?.remoteAddress || '';
    const trusted = this.enabled && this.trust(socketIp);

    const headers = req.headers || {};
    const forwardedFor = trusted ? String(headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean) : [];
    const forwardedProto = trusted ? String(headers['x-forwarded-proto'] || '').split(',')[0]?.trim() : '';
    const forwardedHost = trusted ? String(headers['x-forwarded-host'] || '').split(',')[0]?.trim() : '';

    req.clientIp = forwardedFor[0] || socketIp || null;
    req.ips = forwardedFor.length ? forwardedFor : (socketIp ? [socketIp] : []);
    req.protocol = forwardedProto || (req.raw?.socket?.encrypted ? 'https' : 'http');
    req.hostname = forwardedHost || headers.host || '';
    req._secure = req.protocol === 'https';
    req.secureValue = req._secure;

    return next();
  }
}

function compileTrust(input) {
  if (input === true) return () => true;
  const list = Array.isArray(input) ? input.map(String) : String(input || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) return () => false;
  const set = new Set(list);
  return (ip) => set.has(ip) || set.has(String(ip || '').replace(/^::ffff:/, ''));
}


