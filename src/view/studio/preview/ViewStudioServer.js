'use strict';

import crypto from 'node:crypto';
import http from 'node:http';
import { URL } from 'node:url';

function securityHeaders(
  extra = {},
) {
  return {
    'cache-control':
      'no-store, max-age=0',
    pragma:
      'no-cache',
    'x-content-type-options':
      'nosniff',
    'x-frame-options':
      'DENY',
    'referrer-policy':
      'no-referrer',
    'cross-origin-opener-policy':
      'same-origin',
    'cross-origin-resource-policy':
      'same-origin',
    'permissions-policy':
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    ...extra,
  };
}

function json(
  response,
  status,
  payload,
) {
  const body =
    Buffer.from(
      JSON.stringify(
        payload,
        null,
        2,
      ),
    );

  response.writeHead(
    status,
    securityHeaders({
      'content-type':
        'application/json; charset=utf-8',
      'content-length':
        body.length,
    }),
  );

  response.end(body);
}

function html(
  response,
  status,
  body,
  nonce,
) {
  const bytes =
    Buffer.from(body);

  response.writeHead(
    status,
    securityHeaders({
      'content-type':
        'text/html; charset=utf-8',
      'content-length':
        bytes.length,
      'content-security-policy':
        `default-src 'none'; `
        + `script-src 'nonce-${nonce}'; `
        + `style-src 'nonce-${nonce}'; `
        + `connect-src 'self'; `
        + `img-src 'self' data:; `
        + `base-uri 'none'; `
        + `frame-ancestors 'none'; `
        + `form-action 'none'`,
    }),
  );

  response.end(bytes);
}

export class ViewStudioServer {
  constructor(options = {}) {
    this.manager =
      options.manager;

    this.host =
      String(
        options.host
        || '127.0.0.1',
      );

    this.port =
      Number(options.port) || 0;

    this.token =
      String(
        options.token
        || crypto
          .randomBytes(32)
          .toString('base64url'),
      );

    this.server = null;
  }

  authorized(request) {
    const authorization =
      String(
        request.headers
          .authorization
        || '',
      );

    const token =
      authorization
        .startsWith('Bearer ')
          ? authorization.slice(7)
          : '';

    if (
      !token
      || token.length
        !== this.token.length
    ) {
      return false;
    }

    return crypto.timingSafeEqual(
      Buffer.from(token),
      Buffer.from(this.token),
    );
  }

  async handle(
    request,
    response,
  ) {
    const url =
      new URL(
        request.url || '/',
        `http://${request.headers.host || 'localhost'}`,
      );

    if (url.pathname === '/') {
      const nonce =
        crypto
          .randomBytes(16)
          .toString('base64url');

      html(
        response,
        200,
        `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>RawNode View Studio</title>
<style nonce="${nonce}">
:root{color-scheme:dark;font-family:ui-sans-serif,system-ui;background:#07111f;color:#e6f0ff}
body{margin:0;padding:2rem;max-width:1200px}
main{display:grid;gap:1rem}
.card{background:#0c1b2f;border:1px solid #23446c;border-radius:14px;padding:1rem}
pre{white-space:pre-wrap;overflow:auto}
</style>
</head>
<body>
<main>
<h1>RawNode View Studio</h1>
<p>Read-only presentation control plane.</p>
<div class="card"><strong>Authentication:</strong> bearer token required for API requests.</div>
<pre id="output" class="card">Loading…</pre>
</main>
<script nonce="${nonce}">
const token=location.hash.startsWith('#token=')?decodeURIComponent(location.hash.slice(7)):'';
history.replaceState(null,'',location.pathname);
const output=document.getElementById('output');
fetch('/api/doctor',{headers:{authorization:'Bearer '+token}})
 .then(response=>response.json())
 .then(value=>{output.textContent=JSON.stringify(value,null,2);})
 .catch(error=>{output.textContent=String(error);});
</script>
</body>
</html>`,
        nonce,
      );

      return;
    }

    if (!this.authorized(request)) {
      json(
        response,
        401,
        {
          ok: false,
          error: 'unauthorized',
        },
      );

      return;
    }

    try {
      if (
        url.pathname
        === '/api/doctor'
      ) {
        json(
          response,
          200,
          await this.manager.doctor(),
        );

        return;
      }

      if (
        url.pathname
        === '/api/catalog'
      ) {
        json(
          response,
          200,
          {
            definitions:
              await this.manager.catalog(),
          },
        );

        return;
      }

      if (
        url.pathname
        === '/api/manifest'
      ) {
        json(
          response,
          200,
          await this.manager
            .manifestStatus(),
        );

        return;
      }

      if (
        url.pathname
        === '/api/integrations'
      ) {
        json(
          response,
          200,
          await this.manager
            .integrationAnalyzer
            .all(),
        );

        return;
      }

      json(
        response,
        404,
        {
          ok: false,
          error: 'not-found',
        },
      );
    } catch (error) {
      json(
        response,
        500,
        {
          ok: false,
          error:
            error?.message
            || String(error),
        },
      );
    }
  }

  async start(options = {}) {
    if (this.server) {
      return this.address();
    }

    if (
      ![
        '127.0.0.1',
        '::1',
        'localhost',
      ].includes(this.host)
      && options.allowRemote
        !== true
    ) {
      throw new Error(
        'Remote View Studio binding is disabled.',
      );
    }

    options
      .assertTransportStartAllowed
      ?.();

    this.server =
      http.createServer(
        (
          request,
          response,
        ) => {
          void this.handle(
            request,
            response,
          );
        },
      );

    await new Promise(
      (resolve, reject) => {
        this.server.once(
          'error',
          reject,
        );

        this.server.listen(
          this.port,
          this.host,
          resolve,
        );
      },
    );

    options.signal
      ?.addEventListener?.(
        'abort',
        () => {
          void this.close();
        },
        {
          once: true,
        },
      );

    return this.address();
  }

  address() {
    const address =
      this.server?.address();

    const host =
      typeof address === 'object'
      && address
        ? address.address
        : this.host;

    const port =
      typeof address === 'object'
      && address
        ? address.port
        : this.port;

    return {
      host,
      port,
      token:
        this.token,
      url:
        `http://${host.includes(':') ? `[${host}]` : host}:${port}/#token=${encodeURIComponent(this.token)}`,
    };
  }

  async close() {
    if (!this.server) {
      return;
    }

    const server =
      this.server;

    this.server = null;

    await new Promise(
      (resolve) => {
        server.close(
          () => resolve(),
        );
      },
    );
  }
}

export default ViewStudioServer;
