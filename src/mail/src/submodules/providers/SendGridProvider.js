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
// SendGrid Provider with Attachment and Inline Image Support
// ---------------------------
class SendGridProvider extends Provider {
    // Expects config: { apiKey, debug (optional) }
    sendEmail(options) {
      return new Promise((resolve, reject) => {
        if (this.config.debug) {
          console.log(`[SendGrid] Preparing to send email to ${options.to}`);
        }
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
        // Merge regular attachments.
        let attachments = [];
        if (options.attachments && Array.isArray(options.attachments)) {
          attachments = options.attachments.map(att => ({
            content: att.content,
            filename: att.filename,
            type: att.contentType || 'application/octet-stream',
            disposition: 'attachment'
          }));
        }
        // Merge inline images with disposition 'inline' and include content_id.
        if (options.inlineImages && Array.isArray(options.inlineImages)) {
          const inlineImgs = options.inlineImages.map(img => ({
            content: img.content,
            filename: img.filename,
            type: img.contentType || 'application/octet-stream',
            disposition: 'inline',
            content_id: img.cid || img.filename // Use provided cid or fallback
          }));
          attachments = attachments.concat(inlineImgs);
        }
        if (attachments.length) {
          payload.attachments = attachments;
        }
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
  
        if (this.config.debug) {
          console.log(`[SendGrid] Request options: ${JSON.stringify(requestOptions)}`);
        }
  
        const req = https.request(requestOptions, (res) => {
          let data = '';
          res.on('data', chunk => { data += chunk; });
          res.on('end', () => {
            if (this.config.debug) {
              console.log(`[SendGrid] Response status: ${res.statusCode}, body: ${data}`);
            }
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ status: res.statusCode, message: 'Email sent successfully' });
            } else {
              reject(new Error(`SendGrid error: ${res.statusCode} ${data}`));
            }
          });
        });
        req.on('error', e => {
          if (this.config.debug) {
            console.log(`[SendGrid] Request error: ${e.message}`);
          }
          reject(e);
        });
        req.write(postData);
        req.end();
      });
    }
  }

  module.exports = SendGridProvider

