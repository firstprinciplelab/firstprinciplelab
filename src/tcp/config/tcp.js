'use strict';

const bool = (name, fallback = false) => process.env[name] == null ? fallback : ['1', 'true', 'yes', 'on', 'enabled'].includes(String(process.env[name]).toLowerCase());
const int = (name, fallback) => Number.isFinite(Number(process.env[name])) ? Math.trunc(Number(process.env[name])) : fallback;

export default {
  profile: process.env.TCP_PROFILE || (process.env.NODE_ENV === 'production' ? 'enterprise' : 'compat'),
  default: process.env.TCP_CONNECTION || 'default',
  autoStart: bool('TCP_AUTOSTART', false),
  connections: {
    default: {
      type: process.env.TCP_TYPE || 'server',
      host: process.env.TCP_HOST || '0.0.0.0',
      port: int('TCP_PORT', 7070),
      backlog: int('TCP_BACKLOG', 511),
      compression: { enabled: bool('TCP_COMPRESSION', false), algorithm: process.env.TCP_COMPRESSION_ALGORITHM || 'deflate' },
      observability: { enabled: process.env.TCP_METRICS !== 'false' },
      tls: {
        key: process.env.TCP_TLS_KEY,
        cert: process.env.TCP_TLS_CERT,
        ca: process.env.TCP_TLS_CA,
        minVersion: process.env.TCP_TLS_MIN_VERSION || 'TLSv1.2',
      },
    },
  },
};
