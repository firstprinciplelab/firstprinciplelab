// RawNodeMVC Mail Module with Performance and Scalability Enhancements
// -------------------------------------------------------
// This module uses only Node.js core APIs and vanilla JavaScript.
// It supports connection pooling for SMTP and asynchronous job queue processing,
// in addition to advanced error handling, fallback, templating, attachments, and more.
// -------------------------------------------------------

const https = require('https');
const querystring = require('querystring');
const tls = require('tls');


// RawNodeMVC Mail Module with Performance and Scalability Enhancements
// -------------------------------------------------------
// This module uses only Node.js core APIs and vanilla JavaScript.
// It supports connection pooling for SMTP and asynchronous job queue processing,
// in addition to advanced error handling, fallback, templating, attachments, and more.
// -------------------------------------------------------

// const https = require('https');
// const querystring = require('querystring');
// const tls = require('tls');

// ------------------------------------------------------------------------
// Helper Functions for SMTP Connection Pooling
// ------------------------------------------------------------------------

// Sends an SMTP command and returns a promise that resolves with the response.
function smtpSendCommand(socket, command) {
  return new Promise((resolve, reject) => {
    // Write command to socket.
    socket.write(command + '\r\n');
    let data = '';
    const onData = (chunk) => {
      data += chunk.toString();
      // We assume the response ends with CRLF.
      if (data.endsWith('\r\n')) {
        socket.removeListener('data', onData);
        resolve(data);
      }
    };
    socket.on('data', onData);
    // (In production, consider adding a timeout here.)
  });
}

// Initializes a new persistent SMTP connection and logs in.
function initializeSMTPConnection(config) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: config.host,
      port: config.port,
      rejectUnauthorized: false
    }, async () => {
      try {
        // Wait for the server greeting.
        await new Promise((res) => socket.once('data', res));
        await smtpSendCommand(socket, `EHLO ${config.host}`);
        await smtpSendCommand(socket, 'AUTH LOGIN');
        await smtpSendCommand(socket, Buffer.from(config.username).toString('base64'));
        const authResp = await smtpSendCommand(socket, Buffer.from(config.password).toString('base64'));
        // Optionally, check authResp for success status.
        resolve(socket);
      } catch (err) {
        socket.end();
        reject(err);
      }
    });
    socket.on('error', reject);
  });
}

// ------------------------------------------------------------------------
// Helper Functions for SMTP Connection Pooling
// ------------------------------------------------------------------------

// Sends an SMTP command and returns a promise that resolves with the response.
function smtpSendCommand(socket, command) {
  return new Promise((resolve, reject) => {
    // Write command to socket.
    socket.write(command + '\r\n');
    let data = '';
    const onData = (chunk) => {
      data += chunk.toString();
      // We assume the response ends with CRLF.
      if (data.endsWith('\r\n')) {
        socket.removeListener('data', onData);
        resolve(data);
      }
    };
    socket.on('data', onData);
    // (In production, consider adding a timeout here.)
  });
}

// Initializes a new persistent SMTP connection and logs in.
function initializeSMTPConnection(config) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: config.host,
      port: config.port,
      rejectUnauthorized: false
    }, async () => {
      try {
        // Wait for the server greeting.
        await new Promise((res) => socket.once('data', res));
        await smtpSendCommand(socket, `EHLO ${config.host}`);
        await smtpSendCommand(socket, 'AUTH LOGIN');
        await smtpSendCommand(socket, Buffer.from(config.username).toString('base64'));
        const authResp = await smtpSendCommand(socket, Buffer.from(config.password).toString('base64'));
        // Optionally, check authResp for success status.
        resolve(socket);
      } catch (err) {
        socket.end();
        reject(err);
      }
    });
    socket.on('error', reject);
  });
}

// ------------------------------------------------------------------------
// SMTP Connection Pool Class
// ------------------------------------------------------------------------
class SMTPConnectionPool {
  constructor(config, maxPoolSize = 5) {
    this.config = config;
    this.maxPoolSize = maxPoolSize;
    this.pool = [];          // Idle connections.
    this.activeCount = 0;    // Total connections created.
    this.waitingQueue = [];  // Functions waiting for a connection.
  }
  
  async getConnection() {
    if (this.pool.length > 0) {
      return this.pool.pop();
    } else if (this.activeCount < this.maxPoolSize) {
      this.activeCount++;
      try {
        const conn = await initializeSMTPConnection(this.config);
        return conn;
      } catch (err) {
        this.activeCount--;
        throw err;
      }
    } else {
      // No idle connection and at max capacity: wait.
      return new Promise((resolve) => {
        this.waitingQueue.push(resolve);
      });
    }
  }
  
  releaseConnection(conn) {
    if (this.waitingQueue.length > 0) {
      const nextResolve = this.waitingQueue.shift();
      nextResolve(conn);
    } else {
      this.pool.push(conn);
    }
  }
  
  // Close all idle connections.
  closeAll() {
    this.pool.forEach(conn => conn.end());
    this.pool = [];
  }
}

module.exports = SMTPConnectionPool

