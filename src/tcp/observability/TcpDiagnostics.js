'use strict';
import { redactTcpConfig } from '../config/redaction.js';

export class TcpDiagnostics {
  constructor(target, options = {}) { this.target = target; this.config = options.config || target?.options || null; }
  snapshot() {
    return {
      health: this.target?.health?.() || null,
      pressure: this.target?.pressure?.() || null,
      metrics: this.target?.metricsSnapshot?.() || this.target?.tcpSkin?.metricsSnapshot?.() || null,
      connections: this.target?.connectionsSnapshot?.() || [],
      config: redactTcpConfig(this.config),
      process: { pid: process.pid, uptime: process.uptime(), memory: process.memoryUsage(), versions: { node: process.versions.node } },
      timestamp: Date.now(),
    };
  }
}
export default TcpDiagnostics;
