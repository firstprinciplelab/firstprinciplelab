'use strict';

const net = require('node:net');

function createServer({ authUser = 'user', authPass = 'pass', starttls = false } = {}) {
  return net.createServer((socket) => {
    let dataMode = false;
    let buf = '';

    const write = (s) => socket.write(s + '\r\n');
    write('220 smtp-stub ESMTP');

    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let idx = buf.indexOf('\r\n');
      while (idx !== -1) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        idx = buf.indexOf('\r\n');

        if (dataMode) {
          if (line === '.') {
            dataMode = false;
            write('250 2.0.0 Ok: queued as ABC123');
          }
          continue;
        }

        if (line.startsWith('EHLO')) {
          write('250-smtp-stub');
          if (starttls === true) write('250-STARTTLS');
          write('250-AUTH PLAIN LOGIN');
          write('250 OK');
        } else if (line === 'STARTTLS' && starttls === true) {
          write('454 TLS unavailable in test stub');
        } else if (line === 'AUTH LOGIN') {
          write('334 VXNlcm5hbWU6');
        } else if (line === Buffer.from(authUser).toString('base64')) {
          write('334 UGFzc3dvcmQ6');
        } else if (line === Buffer.from(authPass).toString('base64')) {
          write('235 2.7.0 Authentication successful');
        } else if (line.startsWith('AUTH PLAIN')) {
          write('235 2.7.0 Authentication successful');
        } else if (line.startsWith('MAIL FROM')) {
          write('250 2.1.0 OK');
        } else if (line.startsWith('RCPT TO')) {
          write('250 2.1.5 OK');
        } else if (line === 'DATA') {
          dataMode = true;
          write('354 End data with <CR><LF>.<CR><LF>');
        } else if (line === 'RSET') {
          write('250 OK');
        } else if (line === 'QUIT') {
          write('221 Bye');
          socket.end();
        } else {
          write('250 OK');
        }
      }
    });
  });
}

module.exports = { createServer };
