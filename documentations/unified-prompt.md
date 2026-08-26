I have shared with you the for modules making up Rawnode networking: TCP, UDP, Websocket, and HTTP.  My question for you: can we combine these 4 to implement Unified: rawnode-unified server:  TCP, HTTP, UDP, and Websocket running on the exact same server host at the same time.  Here is the idea: it will all the functionalite of our TCP, Websocket, UDP, And HTTP.  Our current HTTP can be use like this: 

```js

'use strict';

import App from '#http-server';

const app = App();

app.get('/', (_req, res) => {
  res.type('text/plain').send('Hello from RawNode HTTP');
});

app.get('/users/:id', (req, res) => {
  res.json({
    id: req.params.id,
    query: req.query,
    requestId: req.id ?? null,
  });
});

app.post(
  '/echo',
  App.json({ limit: '64kb' }),
  (req, res) => {
    res.status(201).json({
      received: req.body,
    });
  },
);

app.onNotFound((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    method: req.method,
    path: req.path,
  });
});

const server = await app.start({
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
});


app.manageSignals({
  signals: ['SIGINT', 'SIGTERM'],
  timeoutMs: 15_000,
  setExitCode: true,
});
app.listen(3000, () => {
  console.log('server is running on port 3000');
})


```

So our unified server can also be used like this while it has websocket, udp, and tcp functionalities. It will just default to HTTP (or our http-server).

```js

'use strict';

import App from '#rawnode-unified';

const app = App();

app.get('/', (_req, res) => {
  res.type('text/plain').send('Hello from RawNode HTTP');
});

app.get('/users/:id', (req, res) => {
  res.json({
    id: req.params.id,
    query: req.query,
    requestId: req.id ?? null,
  });
});

app.post(
  '/echo',
  App.json({ limit: '64kb' }),
  (req, res) => {
    res.status(201).json({
      received: req.body,
    });
  },
);

app.onNotFound((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    method: req.method,
    path: req.path,
  });
});

const server = await app.start({
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
});


app.manageSignals({
  signals: ['SIGINT', 'SIGTERM'],
  timeoutMs: 15_000,
  setExitCode: true,
});
app.listen(3000, () => {
  console.log('TCP, HTTP, WS, UDP Server is running on port 3000');
})

 

```

It is this possible? If yes, is it worth it? Also if you do not know how implement a server running TCP, UDP, Websocket, and UDP on the exact same port and host just let me know and I will show you the basics of it. 