'use strict';

import net from 'node:net';
import { PhoneValidationError } from '../errors/index.mjs';

function privateIp(host) {
  if (net.isIP(host) === 4) {
    const [a, b] = host.split('.').map(Number);
    return a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 0;
  }
  if (net.isIP(host) === 6) {
    const value = host.toLowerCase();
    return value === '::1' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:');
  }
  return false;
}

export class MediaUrlPolicy {
  constructor(options = {}) {
    this.allowedProtocols = new Set(options.allowedProtocols || ['https:']);
    this.allowedHosts = new Set(options.allowedHosts || []);
    this.allowPrivateHosts = options.allowPrivateHosts === true;
    this.maxUrls = Math.max(1, Number(options.maxUrls) || 10);
    this.maxUrlBytes = Math.max(256, Number(options.maxUrlBytes) || 16 * 1024);
  }

  validate(values = []) {
    const urls = Array.isArray(values) ? values : [values];
    if (urls.length > this.maxUrls) throw new PhoneValidationError(`A maximum of ${this.maxUrls} media URLs is allowed`, { code: 'PHONE_MEDIA_LIMIT' });
    return urls.filter(Boolean).map((value) => {
      if (Buffer.byteLength(String(value)) > this.maxUrlBytes) throw new PhoneValidationError('Media URL is too long', { code: 'PHONE_MEDIA_URL_TOO_LONG' });
      let url;
      try { url = new URL(String(value)); } catch { throw new PhoneValidationError('Media URL is invalid', { code: 'PHONE_MEDIA_URL_INVALID' }); }
      if (!this.allowedProtocols.has(url.protocol)) throw new PhoneValidationError(`Media URL protocol is not allowed: ${url.protocol}`, { code: 'PHONE_MEDIA_PROTOCOL_DENIED' });
      if (!this.allowPrivateHosts && (privateIp(url.hostname) || url.hostname === 'localhost')) throw new PhoneValidationError('Private media hosts are not allowed', { code: 'PHONE_MEDIA_PRIVATE_HOST' });
      if (this.allowedHosts.size && !this.allowedHosts.has(url.hostname)) throw new PhoneValidationError('Media host is not allow-listed', { code: 'PHONE_MEDIA_HOST_DENIED' });
      url.username = '';
      url.password = '';
      return url.href;
    });
  }
}

export default MediaUrlPolicy;
