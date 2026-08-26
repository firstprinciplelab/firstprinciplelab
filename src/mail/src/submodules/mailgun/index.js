// // RawNodeMVC Mail Module
// // -------------------------------------------
// // This module is built using only Node.js core APIs (https, tls, etc.) and vanilla JavaScript.
// // It implements a unified interface to send emails for user registration, account verification,
// // password changes, notifications, invoices, etc., and supports integration with popular email
// // providers such as Mailgun, SendGrid, and Gmail via SMTP.
// // -------------------------------------------

// // Required Node.js core modules
const https = require('https');
const querystring = require('querystring');
const tls = require('tls');

// ---------------------------
// Mailgun Provider
// ---------------------------
class MailgunProvider extends Provider {
    // Expects config: { domain, apiKey }
    sendEmail(options) {
      return new Promise((resolve, reject) => {
        // Mailgun API endpoint
        const postData = querystring.stringify({
          from: options.from || `no-reply@${this.config.domain}`,
          to: options.to,
          subject: options.subject,
          text: options.text,
          html: options.html || ''
        });
        const auth = Buffer.from(`api:${this.config.apiKey}`).toString('base64');
        const requestOptions = {
          hostname: 'api.mailgun.net',
          port: 443,
          path: `/v3/${this.config.domain}/messages`,
          method: 'POST',
          headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(postData)
          }
        };
  
        const req = https.request(requestOptions, (res) => {
          let data = '';
          res.on('data', (chunk) => { data += chunk; });
          res.on('end', () => {
            if (res.statusCode === 200) {
              resolve(JSON.parse(data));
            } else {
              reject(new Error(`Mailgun error: ${res.statusCode} ${data}`));
            }
          });
        });
        req.on('error', (e) => reject(e));
        req.write(postData);
        req.end();
      });
    }
  }

  module.exports = MailgunProvider

