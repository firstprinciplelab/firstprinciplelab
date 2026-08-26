// ------------------------------------------------------------------------
// Mailgun and SendGrid Providers remain largely unchanged (omitted here for brevity)
// ------------------------------------------------------------------------

// For brevity, we assume MailgunProvider and SendGridProvider are as before.
// They handle attachments/inline images using HTTPS requests.

// ------------------------------------------------------------------------
// SMTP Provider with Connection Pooling
// ------------------------------------------------------------------------
class SMTPProvider extends Provider {
    // Expects config: { host, port, secure, username, password, debug, pooling (optional), poolSize (optional) }
    constructor(config) {
      super(config);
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
  }
  

