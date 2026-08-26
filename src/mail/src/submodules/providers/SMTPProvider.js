const https = require('https');
const querystring = require('querystring');
const tls = require('tls');
const crypto = require('crypto');

const SMTPConnectionPool = require('../connection');
const Provider  = require('../provider')

// ------------------------------------------------------------------------
// DKIM Signing Helper Function
// ------------------------------------------------------------------------
// This simplified implementation signs selected headers using RSA-SHA256.
function dkimSignEmail(message, dkimConfig) {
  // dkimConfig should include: dkimDomain, dkimSelector, dkimPrivateKey, headers (optional)
  // Split the message into headers and body.
  const parts = message.split('\r\n\r\n');
  const headers = parts[0];
  const body = parts.slice(1).join('\r\n\r\n');

  // Use the provided headers to sign, or default to common ones.
  const headersToSign = dkimConfig.headers || ['from', 'subject', 'date'];
  const headerLines = headers.split('\r\n');
  let signingData = '';
  headersToSign.forEach((headerName) => {
    // Find all lines that start with the header name (case-insensitive).
    headerLines.forEach((line) => {
      if (line.toLowerCase().startsWith(headerName.toLowerCase() + ':')) {
        signingData += line.trim() + '\r\n';
      }
    });
  });

  // Compute body hash using SHA-256 and base64-encode it.
  const bodyHash = crypto.createHash('sha256').update(body).digest('base64');

  // Sign the headers using RSA-SHA256.
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingData);
  const signature = signer.sign(dkimConfig.dkimPrivateKey, 'base64');

  // Build a simplified DKIM-Signature header.
  let dkimHeader = `DKIM-Signature: v=1; a=rsa-sha256; d=${dkimConfig.dkimDomain}; s=${dkimConfig.dkimSelector}; `;
  dkimHeader += `h=${headersToSign.join(':')}; bh=${bodyHash}; b=${signature};`;

  // Prepend the DKIM-Signature header to the original message.
  return dkimHeader + '\r\n' + message;
}

// ------------------------------------------------------------------------
// Reputation Monitoring Function
// ------------------------------------------------------------------------
function startReputationMonitoring(config, logger) {
  if (!config.reputationApiUrl) return;
  const interval = config.reputationInterval || 3600000; // Default: every hour
  setInterval(() => {
    https.get(config.reputationApiUrl, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const reputation = JSON.parse(data);
          logger(`Sender reputation score: ${reputation.senderScore || 'N/A'}`);
        } catch (e) {
          logger('Failed to parse reputation data:', e.message);
        }
      });
    }).on('error', (err) => {
      logger('Error fetching reputation data:', err.message);
    });
  }, interval);
}

// ------------------------------------------------------------------------
// SMTP Provider with DKIM Signing (if configured)
// ------------------------------------------------------------------------
class SMTPProvider  extends Provider {
  // Expects config: { host, port, secure, username, password, debug, dkim (optional) }
  constructor(config) {
    super(config);
    this.config = config;
    // If pooling is enabled, create a connection pool.
    if (config.pooling) {
        this.pool = new SMTPConnectionPool(config, config.poolSize || 5);
      }
  }

   // Sends an email using a given connection. Uses RSET to reset connection state.
   smtpSendEmailUsingConnection(socket, options) {
    return new Promise(async (resolve, reject) => {
      const fromAddress = options.from || this.config.username;
      let messageLines = [];
      // Build the MIME message (handling attachments/inline images as before).
      if ((options.attachments && options.attachments.length) || (options.inlineImages && options.inlineImages.length)) {
        const boundary = '----=_Boundary_' + Date.now();
        messageLines.push(`From: ${fromAddress}`);
        messageLines.push(`To: ${options.to}`);
        messageLines.push(`Subject: ${options.subject}`);
        messageLines.push('MIME-Version: 1.0');
        messageLines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
        messageLines.push('');
        // Email body.
        messageLines.push(`--${boundary}`);
        if (options.html) {
          messageLines.push('Content-Type: text/html; charset=utf-8');
        } else {
          messageLines.push('Content-Type: text/plain; charset=utf-8');
        }
        messageLines.push('');
        messageLines.push(options.text || options.html || '');
        // Inline images.
        if (options.inlineImages && Array.isArray(options.inlineImages)) {
          options.inlineImages.forEach(img => {
            messageLines.push(`--${boundary}`);
            messageLines.push(`Content-Type: ${img.contentType || 'application/octet-stream'}`);
            messageLines.push(`Content-Disposition: inline; filename="${img.filename}"`);
            messageLines.push(`Content-Transfer-Encoding: base64`);
            messageLines.push(`Content-ID: <${img.cid || img.filename}>`);
            messageLines.push('');
            messageLines.push(img.content);
          });
        }
        // Regular attachments.
        if (options.attachments && Array.isArray(options.attachments)) {
          options.attachments.forEach(att => {
            messageLines.push(`--${boundary}`);
            messageLines.push(`Content-Type: ${att.contentType || 'application/octet-stream'}`);
            messageLines.push(`Content-Disposition: attachment; filename="${att.filename}"`);
            messageLines.push('Content-Transfer-Encoding: base64');
            messageLines.push('');
            messageLines.push(att.content);
          });
        }
        messageLines.push(`--${boundary}--`);
      } else {
        // Simple message.
        messageLines.push(`From: ${fromAddress}`);
        messageLines.push(`To: ${options.to}`);
        messageLines.push(`Subject: ${options.subject}`);
        if (options.html) {
          messageLines.push('MIME-Version: 1.0');
          messageLines.push('Content-Type: text/html; charset=utf-8');
        } else {
          messageLines.push('Content-Type: text/plain; charset=utf-8');
        }
        messageLines.push('');
        messageLines.push(options.text || options.html || '');
      }
      const message = messageLines.join('\r\n');
      
      try {
        if (this.config.debug) console.log(`[SMTP] Using pooled connection for ${options.to}`);
        await smtpSendCommand(socket, `MAIL FROM:<${fromAddress}>`);
        await smtpSendCommand(socket, `RCPT TO:<${options.to}>`);
        await smtpSendCommand(socket, 'DATA');
        await smtpSendCommand(socket, message + '\r\n.');
        // Instead of QUIT, send RSET to reset connection for reuse.
        await smtpSendCommand(socket, 'RSET');
        resolve({ status: 'sent', message: 'Email sent via pooled SMTP connection' });
      } catch (err) {
        reject(err);
      }
    });
  }
  sendEmail(options) {
    // If pooling is enabled, use the connection pool.
    if (this.config.pooling && this.pool) {
      return new Promise(async (resolve, reject) => {
        try {
          const conn = await this.pool.getConnection();
          const result = await this.smtpSendEmailUsingConnection(conn, options);
          this.pool.releaseConnection(conn);
          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
    } else {
      // Fallback: open a new connection, send email, then QUIT.
      return new Promise((resolve, reject) => {
        const fromAddress = options.from || this.config.username;
        let messageLines = [];
        if ((options.attachments && options.attachments.length) || (options.inlineImages && options.inlineImages.length)) {
          const boundary = '----=_Boundary_' + Date.now();
          messageLines.push(`From: ${fromAddress}`);
          messageLines.push(`To: ${options.to}`);
          messageLines.push(`Subject: ${options.subject}`);
          messageLines.push('MIME-Version: 1.0');
          messageLines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
          messageLines.push('');
          messageLines.push(`--${boundary}`);
          if (options.html) {
            messageLines.push('Content-Type: text/html; charset=utf-8');
          } else {
            messageLines.push('Content-Type: text/plain; charset=utf-8');
          }
          messageLines.push('');
          messageLines.push(options.text || options.html || '');
          if (options.inlineImages && Array.isArray(options.inlineImages)) {
            options.inlineImages.forEach(img => {
              messageLines.push(`--${boundary}`);
              messageLines.push(`Content-Type: ${img.contentType || 'application/octet-stream'}`);
              messageLines.push(`Content-Disposition: inline; filename="${img.filename}"`);
              messageLines.push(`Content-Transfer-Encoding: base64`);
              messageLines.push(`Content-ID: <${img.cid || img.filename}>`);
              messageLines.push('');
              messageLines.push(img.content);
            });
          }
          if (options.attachments && Array.isArray(options.attachments)) {
            options.attachments.forEach(att => {
              messageLines.push(`--${boundary}`);
              messageLines.push(`Content-Type: ${att.contentType || 'application/octet-stream'}`);
              messageLines.push(`Content-Disposition: attachment; filename="${att.filename}"`);
              messageLines.push('Content-Transfer-Encoding: base64');
              messageLines.push('');
              messageLines.push(att.content);
            });
          }
          messageLines.push(`--${boundary}--`);
        } else {
          messageLines.push(`From: ${fromAddress}`);
          messageLines.push(`To: ${options.to}`);
          messageLines.push(`Subject: ${options.subject}`);
          if (options.html) {
            messageLines.push('MIME-Version: 1.0');
            messageLines.push('Content-Type: text/html; charset=utf-8');
          } else {
            messageLines.push('Content-Type: text/plain; charset=utf-8');
          }
          messageLines.push('');
          messageLines.push(options.text || options.html || '');
        }
        const message = messageLines.join('\r\n');
  
        const socket = tls.connect({
          host: this.config.host,
          port: this.config.port,
          rejectUnauthorized: false
        }, async () => {
          try {
            await new Promise((res) => socket.once('data', res));
            await smtpSendCommand(socket, `EHLO ${this.config.host}`);
            await smtpSendCommand(socket, `MAIL FROM:<${fromAddress}>`);
            await smtpSendCommand(socket, `RCPT TO:<${options.to}>`);
            await smtpSendCommand(socket, 'DATA');
            await smtpSendCommand(socket, message + '\r\n.');
            await smtpSendCommand(socket, 'QUIT');
            resolve({ status: 'sent', message: 'Email sent via SMTP without pooling' });
          } catch (err) {
            socket.end();
            reject(err);
          }
        });
        socket.on('error', (err) => reject(err));
      });
    }
  }
  
  sendEmail0(options) {
    return new Promise((resolve, reject) => {
      const fromAddress = options.from || this.config.username;
      let messageLines = [];
      // Build the MIME message (simplified; attachments/inline images omitted for brevity).
      messageLines.push(`From: ${fromAddress}`);
      messageLines.push(`To: ${options.to}`);
      messageLines.push(`Subject: ${options.subject}`);
      // For SPF/DMARC, you might include an informational header.
      messageLines.push(`X-SPF-Result: pass`);
      messageLines.push(`X-DMARC-Policy: reject`);
      if (options.html) {
        messageLines.push('MIME-Version: 1.0');
        messageLines.push('Content-Type: text/html; charset=utf-8');
      } else {
        messageLines.push('Content-Type: text/plain; charset=utf-8');
      }
      messageLines.push('');
      messageLines.push(options.text || options.html || '');
      let message = messageLines.join('\r\n');
      
      // If DKIM configuration is provided, sign the email.
      if (this.config.dkim) {
        try {
          message = dkimSignEmail(message, this.config.dkim);
          if (this.config.debug) console.log('[SMTP] DKIM signature added.');
        } catch (err) {
          return reject(new Error('DKIM signing failed: ' + err.message));
        }
      }
      
      // Establish a TLS connection to the SMTP server.
      const socket = tls.connect({
        host: this.config.host,
        port: this.config.port,
        rejectUnauthorized: false
      }, async () => {
        try {
          // Wait for server greeting.
          await new Promise((res) => socket.once('data', res));
          await smtpSendCommand(socket, `EHLO ${this.config.host}`);
          await smtpSendCommand(socket, `MAIL FROM:<${fromAddress}>`);
          await smtpSendCommand(socket, `RCPT TO:<${options.to}>`);
          await smtpSendCommand(socket, 'DATA');
          await smtpSendCommand(socket, message + '\r\n.');
          await smtpSendCommand(socket, 'QUIT');
          resolve({ status: 'sent', message: 'Email sent via SMTP with DKIM signing (if configured)' });
        } catch (err) {
          socket.end();
          reject(err);
        }
      });
      socket.on('error', (err) => reject(err));
    });
  }
}

// ------------------------------------------------------------------------
// SMTP Command Helper (as before)
// ------------------------------------------------------------------------
function smtpSendCommand(socket, command) {
  return new Promise((resolve, reject) => {
    socket.write(command + '\r\n');
    let data = '';
    const onData = (chunk) => {
      data += chunk.toString();
      if (data.endsWith('\r\n')) {
        socket.removeListener('data', onData);
        resolve(data);
      }
    };
    socket.on('data', onData);
  });
}

module.exports  = SMTPProvider


