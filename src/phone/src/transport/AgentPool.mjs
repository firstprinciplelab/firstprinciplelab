'use strict';

import http from 'node:http';
import https from 'node:https';

export class AgentPool {
  constructor(options = {}) {
    const common = {
      keepAlive: options.keepAlive !== false,
      keepAliveMsecs: Math.max(100, Number(options.keepAliveMsecs) || 1000),
      maxSockets: Math.max(1, Number(options.maxSockets) || 64),
      maxFreeSockets: Math.max(1, Number(options.maxFreeSockets) || 16),
      scheduling: options.scheduling || 'lifo',
      timeout: Math.max(0, Number(options.socketTimeoutMs) || 30_000),
    };
    this.http = options.httpAgent || new http.Agent(common);
    this.https = options.httpsAgent || new https.Agent({ ...common, rejectUnauthorized: options.rejectUnauthorized !== false, ca: options.ca });
  }
  get(protocol) { return protocol === 'http:' ? this.http : this.https; }
  close() { this.http.destroy(); this.https.destroy(); }
}

export default AgentPool;
