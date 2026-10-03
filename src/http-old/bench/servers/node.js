'use strict';

import http from 'node:http';

const port = Number(process.env.PORT || 3000);
const host = String(process.env.HOST || '127.0.0.1');
const scenario = String(process.env.SCENARIO || 'hello');
const routes = Number(process.env.ROUTES || 10_000);
const mwDepth = Number(process.env.MW || 50);
const routeSet = scenario === 'many_routes'
  ? new Set(Array.from({ length: routes }, (_, index) => `/r${index}`).concat('/target'))
  : null;

const server = http.createServer((req, res) => {
  const path = String(req.url || '/').split('?', 1)[0];
  let body = 'ok';
  let status = 200;
  let type = 'text/plain; charset=utf-8';

  switch (scenario) {
    case 'hello': if (path !== '/') status = 404; break;
    case 'params': {
      const match = /^\/users\/([^/]+)$/.exec(path);
      if (!match) status = 404;
      else body = match[1];
      break;
    }
    case 'use_params': if (!/^\/api\/[^/]+\/users\/[^/]+$/.test(path)) status = 404; break;
    case 'use_wildcard': if (!path.startsWith('/assets/')) status = 404; break;
    case 'format':
      if (path !== '/fmt') status = 404;
      else if (String(req.headers.accept || '').includes('application/json')) { body = '{"ok":true}'; type = 'application/json; charset=utf-8'; }
      else { body = '<p>ok</p>'; type = 'text/html; charset=utf-8'; }
      break;
    case 'middleware':
      if (path !== '/') status = 404;
      else { for (let index = 0; index < mwDepth; index++) void index; }
      break;
    case 'many_routes': if (!routeSet.has(path)) status = 404; break;
    case 'json': body = '{"ok":true,"runtime":"node"}'; type = 'application/json; charset=utf-8'; break;
    case 'async': break;
    default: status = 404;
  }

  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.end(status === 404 ? 'Not Found' : body);
});

server.listen(port, host, () => process.stdout.write(`node:http bench :${port} scenario=${scenario}\n`));
const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
