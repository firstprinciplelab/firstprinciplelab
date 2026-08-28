'use strict';

import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import CommissioningReport from '../../app/Identity/Commissioning/CommissioningReport.js';
import HttpAcceptanceProbe from '../../app/Identity/Commissioning/HttpAcceptanceProbe.js';

test('HTTP probe proves sign-in, rotated cookie, workspace access, and anonymous denial', async (t) => {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/sign-in') {
      res.setHeader('set-cookie', 'preflight=one; Path=/; HttpOnly');
      res.end('<form><input type="hidden" name="_csrf" value="token"></form>');
      return;
    }

    if (req.method === 'POST' && req.url === '/sign-in') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        if (body.includes('owner%40example.test') && body.includes('correct-password')) {
          res.statusCode = 303;
          res.setHeader('location', '/workspace');
          res.setHeader('set-cookie', 'session=rotated; Path=/; HttpOnly');
          res.end();
          return;
        }

        res.statusCode = 422;
        res.end('Invalid credentials');
      });
      return;
    }

    if (req.method === 'GET' && req.url === '/workspace') {
      if (String(req.headers.cookie || '').includes('session=rotated')) {
        res.statusCode = 200;
        res.end('workspace');
      } else {
        res.statusCode = 302;
        res.setHeader('location', '/sign-in');
        res.end();
      }
      return;
    }

    res.statusCode = 404;
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  const report = new CommissioningReport();

  await new HttpAcceptanceProbe({
    baseUrl: `http://127.0.0.1:${address.port}`,
    email: 'owner@example.test',
    password: 'correct-password',
    required: true,
  }).run({ report });

  report.complete();

  assert.equal(report.accepted, true);
  assert.equal(report.checks[0].status, 'PASS');
});
