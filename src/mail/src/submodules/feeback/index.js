// RawNodeMVC Mail Module
// -------------------------------------------
// This module is built using only Node.js core APIs (https, tls, etc.) and vanilla JavaScript.
// It implements a unified interface to send emails for user registration, account verification,
// password changes, notifications, invoices, etc., and supports integration with popular email
// providers such as Mailgun, SendGrid, and Gmail via SMTP.
// -------------------------------------------

// Required Node.js core modules
const https = require('https');
const querystring = require('querystring');
const tls = require('tls');

// Base Provider class that other providers extend
class Provider {
  constructor(config) {
    this.config = config;
  }
  // Abstract method: sendEmail(options)
  sendEmail(options) {
    throw new Error('sendEmail() must be implemented by the provider.');
  }
}

module.exports = Provider

