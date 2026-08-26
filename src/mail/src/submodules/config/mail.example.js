'use strict';

module.exports = {
  env: process.env.APP_ENV || process.env.NODE_ENV || 'development',

  default: process.env.MAIL_PROVIDER || 'debug',

  drivers: {
    mailgun: {
      domain: process.env.MAILGUN_DOMAIN || '',
      apiKey: process.env.MAILGUN_API_KEY || '',
      region: process.env.MAILGUN_REGION || 'us',
    },
    sendgrid: {
      apiKey: process.env.SENDGRID_API_KEY || '',
    },
    smtp: {
      host: process.env.MAIL_SMTP_HOST || '',
      port: Number(process.env.MAIL_SMTP_PORT || 587),
      secure: process.env.MAIL_SMTP_SECURE === 'true',
      user: process.env.MAIL_SMTP_USER || '',
      pass: process.env.MAIL_SMTP_PASS || '',
    },
    debug: {
      dir: process.env.MAIL_DEBUG_DIR || './var/mail-debug',
    },
  },

  webhooks: {
    mailgun: { signingKey: process.env.MAILGUN_SIGNING_KEY || '' },
    sendgrid: { publicKey: process.env.SENDGRID_WEBHOOK_PUBLIC_KEY || '' },
  },

  suppression: {
    driver: process.env.MAIL_SUPPRESSION_DRIVER || 'memory',
    dir: process.env.MAIL_SUPPRESSION_DIR || './var/mail-suppressions',
  },

  deliverability: {
    unsubscribe: {
      baseUrl: process.env.MAIL_UNSUBSCRIBE_URL || '',
      mailto: process.env.MAIL_UNSUBSCRIBE_MAILTO || '',
      secret: process.env.MAIL_UNSUBSCRIBE_SECRET || process.env.APP_KEY || '',
      oneClick: process.env.MAIL_UNSUBSCRIBE_ONE_CLICK !== 'false',
    },
    dns: {
      enabled: process.env.MAIL_DNS_CHECKS === 'true',
      timeoutMs: Number(process.env.MAIL_DNS_TIMEOUT_MS || 1500),
    },
  },

  events: {
    fs: {
      enabled: process.env.MAIL_EVENTS_FS === 'true',
      dir: process.env.MAIL_EVENTS_DIR || './var/mail-events',
    },
  },

  status: {
    ttlMs: Number(process.env.MAIL_STATUS_TTL_MS || 7 * 24 * 60 * 60 * 1000),
    maxHistory: Number(process.env.MAIL_STATUS_HISTORY || 20),
  },

  outbox: {
    fs: {
      enabled: process.env.MAIL_OUTBOX_FS === 'true',
      dir: process.env.MAIL_OUTBOX_DIR || './var/mail-outbox',
      fsync: process.env.MAIL_OUTBOX_FSYNC === 'true',
    },
  },

  queue: {
    concurrency: Number(process.env.MAIL_QUEUE_CONCURRENCY || 4),
    store: {
      type: process.env.MAIL_QUEUE_STORE || 'memory',
      dir: process.env.MAIL_QUEUE_DIR || './var/mail-queue',
      fsync: process.env.MAIL_QUEUE_FSYNC === 'true',
    },
  },

  dkim: {
    domain: process.env.MAIL_DKIM_DOMAIN || '',
    selector: process.env.MAIL_DKIM_SELECTOR || 'rn1',
    privateKeyPem: process.env.MAIL_DKIM_PRIVATE_KEY_PEM || '',
    privateKeyPath: process.env.MAIL_DKIM_KEY_PATH || '',
    streaming: true,
    algorithm: 'rsa-sha256',
    headers: ['from', 'to', 'subject', 'date', 'message-id', 'mime-version', 'content-type', 'reply-to'],
  },
};
