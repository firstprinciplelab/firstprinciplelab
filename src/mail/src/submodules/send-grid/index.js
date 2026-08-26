
const https = require('https');
const querystring = require('querystring');
const tls = require('tls');
// ---------------------------
// SendGrid Provider
// ---------------------------
class SendGridProvider extends Provider {
    // Expects config: { apiKey }
    sendEmail(options) {
      return new Promise((resolve, reject) => {
        // Build the SendGrid payload as JSON.
        const payload = {
          personalizations: [{
            to: [{ email: options.to }],
            subject: options.subject
          }],
          from: { email: options.from || 'no-reply@example.com' },
          content: [{
            type: options.html ? 'text/html' : 'text/plain',
            value: options.html || options.text
          }]
        };
  
        const postData = JSON.stringify(payload);
        const requestOptions = {
          hostname: 'api.sendgrid.com',
          port: 443,
          path: '/v3/mail/send',
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.config.apiKey}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData)
          }
        };
  
        const req = https.request(requestOptions, (res) => {
          let data = '';
          res.on('data', chunk => { data += chunk; });
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ status: res.statusCode, message: 'Email sent successfully' });
            } else {
              reject(new Error(`SendGrid error: ${res.statusCode} ${data}`));
            }
          });
        });
        req.on('error', e => reject(e));
        req.write(postData);
        req.end();
      });
    }
  }

  module.exports = SendGridProvider

