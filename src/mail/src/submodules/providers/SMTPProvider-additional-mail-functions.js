// ---------------------------
// SMTP Provider with Attachment and Inline Image Support
// ---------------------------
class SMTPProvider extends Provider {
    // Expects config: { host, port, secure, username, password, debug (optional) }
    sendEmail(options) {
      return new Promise((resolve, reject) => {
        if (this.config.debug) {
          console.log(`[SMTP] Preparing to send email to ${options.to}`);
        }
        const fromAddress = options.from || this.config.username;
        let messageLines = [];
        // Check if there are attachments or inline images.
        if ((options.attachments && options.attachments.length) || (options.inlineImages && options.inlineImages.length)) {
          const boundary = '----=_Boundary_' + Date.now();
          messageLines.push(`From: ${fromAddress}`);
          messageLines.push(`To: ${options.to}`);
          messageLines.push(`Subject: ${options.subject}`);
          messageLines.push('MIME-Version: 1.0');
          messageLines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
          messageLines.push('');
          // Main email body as first part.
          messageLines.push(`--${boundary}`);
          if (options.html) {
            messageLines.push('Content-Type: text/html; charset=utf-8');
          } else {
            messageLines.push('Content-Type: text/plain; charset=utf-8');
          }
          messageLines.push('');
          messageLines.push(options.text || options.html || '');
          // Add inline images.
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
          // Add regular attachments.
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
          // Simple message without attachments.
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
        }, () => {
          let buffer = '';
          const sendCommand = (cmd) => {
            if (this.config.debug) {
              console.log(`[SMTP] Sending command: ${cmd}`);
            }
            socket.write(cmd + '\r\n');
          };
  
          const onData = (data) => {
            buffer += data.toString();
            if (buffer.endsWith('\r\n')) {
              processResponse(buffer);
              buffer = '';
            }
          };
  
          let step = 0;
          const processResponse = (response) => {
            if (this.config.debug) {
              console.log(`[SMTP] Step ${step} response: ${response}`);
            }
            try {
              switch (step) {
                case 0:
                  sendCommand(`EHLO ${this.config.host}`);
                  step++;
                  break;
                case 1:
                  sendCommand('AUTH LOGIN');
                  step++;
                  break;
                case 2:
                  sendCommand(Buffer.from(this.config.username).toString('base64'));
                  step++;
                  break;
                case 3:
                  sendCommand(Buffer.from(this.config.password).toString('base64'));
                  step++;
                  break;
                case 4:
                  sendCommand(`MAIL FROM:<${fromAddress}>`);
                  step++;
                  break;
                case 5:
                  sendCommand(`RCPT TO:<${options.to}>`);
                  step++;
                  break;
                case 6:
                  sendCommand('DATA');
                  step++;
                  break;
                case 7:
                  sendCommand(message + '\r\n.');
                  step++;
                  break;
                case 8:
                  sendCommand('QUIT');
                  socket.end();
                  resolve({ status: 'sent', message: 'Email sent via SMTP' });
                  break;
                default:
                  break;
              }
            } catch (err) {
              reject(err);
              socket.end();
            }
          };
  
          socket.on('data', onData);
        });
  
        socket.on('error', (err) => {
          if (this.config.debug) {
            console.log(`[SMTP] Socket error: ${err.message}`);
          }
          reject(err);
        });
      });
    }
  }

