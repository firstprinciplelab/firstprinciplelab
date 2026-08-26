
const https = require('https');
const querystring = require('querystring');
const tls = require('tls');

// ---------------------------
// SMTP Provider for Gmail (and other SMTP servers)
// ---------------------------
class SMTPProvider extends Provider {
    // Expects config: { host, port, secure, username, password }
    // For Gmail, host: 'smtp.gmail.com', port: 465, secure: true
    sendEmail(options) {
      return new Promise((resolve, reject) => {
        // Build raw email content
        const messageLines = [];
        messageLines.push(`From: ${options.from || this.config.username}`);
        messageLines.push(`To: ${options.to}`);
        messageLines.push(`Subject: ${options.subject}`);
        messageLines.push('Content-Type: text/plain; charset=utf-8');
        messageLines.push('');
        messageLines.push(options.text || options.html || '');
        const message = messageLines.join('\r\n');
  
        // Establish a TLS connection (if secure) or plain net connection.
        const socket = tls.connect({
          host: this.config.host,
          port: this.config.port,
          rejectUnauthorized: false
        }, () => {
          // Helper function to write to socket and wait for response
          let buffer = '';
          const sendCommand = (cmd) => {
            socket.write(cmd + '\r\n');
          };
  
          const onData = (data) => {
            buffer += data.toString();
            // Look for complete response (ends with CRLF)
            if (buffer.endsWith('\r\n')) {
              processResponse(buffer);
              buffer = '';
            }
          };
  
          let step = 0;
          const processResponse = (response) => {
            // Uncomment to debug each SMTP step:
            // console.log(`Step ${step} response: ${response}`);
            try {
              switch (step) {
                case 0: // Server greeting, send EHLO
                  sendCommand(`EHLO ${this.config.host}`);
                  step++;
                  break;
                case 1: // EHLO response, start AUTH LOGIN
                  sendCommand('AUTH LOGIN');
                  step++;
                  break;
                case 2: // Expect username prompt, send base64 username
                  sendCommand(Buffer.from(this.config.username).toString('base64'));
                  step++;
                  break;
                case 3: // Expect password prompt, send base64 password
                  sendCommand(Buffer.from(this.config.password).toString('base64'));
                  step++;
                  break;
                case 4: // Auth successful, send MAIL FROM
                  sendCommand(`MAIL FROM:<${options.from || this.config.username}>`);
                  step++;
                  break;
                case 5: // Send RCPT TO
                  sendCommand(`RCPT TO:<${options.to}>`);
                  step++;
                  break;
                case 6: // Send DATA command
                  sendCommand('DATA');
                  step++;
                  break;
                case 7: // Send email message and end with single dot on a line
                  sendCommand(message + '\r\n.');
                  step++;
                  break;
                case 8: // QUIT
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
          reject(err);
        });
      });
    }
  }
  module.exports = SMTPProvider

