// RawNodeMVC Mail Module with Attachments, Inline Images, and Batch Sending
// -------------------------------------------------------
// This module uses only Node.js core APIs and vanilla JavaScript.
// It supports multiple providers (Mailgun, SendGrid, and SMTP) with advanced error handling,
// fallback mechanisms, a custom template engine, attachment/inline image support, and batch sending.
// -------------------------------------------------------

const https = require('https');
const querystring = require('querystring');
const tls = require('tls');

const Provider  = require('../provider')

// ---------------------------
// Helper: Build Multipart Form Data (for Mailgun)
// ---------------------------
// Now accepts regular attachments and inline images.
function buildMultipartFormData(fields, attachments = [], inlineImages = []) {
  const boundary = '----WebKitFormBoundary' + Math.random().toString(16).substr(2);
  let body = '';
  // Append text fields.
  for (const key in fields) {
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="${key}"\r\n\r\n`;
    body += `${fields[key]}\r\n`;
  }
  // Append regular attachments.
  attachments.forEach((att) => {
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="attachment"; filename="${att.filename}"\r\n`;
    body += `Content-Type: ${att.contentType || 'application/octet-stream'}\r\n\r\n`;
    body += `${att.content}\r\n`;
  });
  // Append inline images.
  inlineImages.forEach((img) => {
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="inline"; filename="${img.filename}"\r\n`;
    body += `Content-Type: ${img.contentType || 'application/octet-stream'}\r\n\r\n`;
    body += `${img.content}\r\n`;
  });
  body += `--${boundary}--\r\n`;
  return { body, boundary };
}


// ---------------------------
// Mailgun Provider with Attachment and Inline Image Support
// ---------------------------
class MailgunProvider extends Provider {
  // Expects config: { domain, apiKey, debug (optional) }
  sendEmail(options) {
    return new Promise((resolve, reject) => {
      if (this.config.debug) {
        console.log(`[Mailgun] Preparing to send email to ${options.to}`);
      }
      let postData, headers;
      const path = `/v3/${this.config.domain}/messages`;
      // If either attachments or inline images exist, use multipart/form-data.
      if ((options.attachments && options.attachments.length) || (options.inlineImages && options.inlineImages.length)) {
        const fields = {
          from: options.from || `no-reply@${this.config.domain}`,
          to: options.to,
          subject: options.subject,
          text: options.text,
          html: options.html || ''
        };
        const multipart = buildMultipartFormData(fields, options.attachments || [], options.inlineImages || []);
        postData = multipart.body;
        headers = {
          'Authorization': `Basic ${Buffer.from(`api:${this.config.apiKey}`).toString('base64')}`,
          'Content-Type': `multipart/form-data; boundary=${multipart.boundary}`,
          'Content-Length': Buffer.byteLength(postData)
        };
      } else {
        // Otherwise, use URL-encoded form.
        postData = querystring.stringify({
          from: options.from || `no-reply@${this.config.domain}`,
          to: options.to,
          subject: options.subject,
          text: options.text,
          html: options.html || ''
        });
        headers = {
          'Authorization': `Basic ${Buffer.from(`api:${this.config.apiKey}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData)
        };
      }
      const requestOptions = {
        hostname: 'api.mailgun.net',
        port: 443,
        path,
        method: 'POST',
        headers
      };

      if (this.config.debug) {
        console.log(`[Mailgun] Request options: ${JSON.stringify(requestOptions)}`);
      }

      const req = https.request(requestOptions, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          if (this.config.debug) {
            console.log(`[Mailgun] Response status: ${res.statusCode}, body: ${data}`);
          }
          if (res.statusCode === 200) {
            resolve(JSON.parse(data));
          } else {
            reject(new Error(`Mailgun error: ${res.statusCode} ${data}`));
          }
        });
      });
      req.on('error', (e) => {
        if (this.config.debug) {
          console.log(`[Mailgun] Request error: ${e.message}`);
        }
        reject(e);
      });
      req.write(postData);
      req.end();
    });
  }
}

module.exports = MailgunProvider

