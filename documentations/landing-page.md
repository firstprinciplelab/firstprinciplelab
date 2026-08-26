## ADD THE FOLLOWING


```js
import Unified from '#unified';

const app = Unified({profile: 'production'});

const {ws, tcp, udp} = app;

app.get('/', (_req, res) => {res.type('text/plain').send('Hello from RawNode Unified HTTP');});

// WebSocket
ws.on('connection', (socket) => socket.emit('server:welcome', {socketId: socket.id}););

// RawNode TCP
tcp.on('connection', (socket) => socket.emit('server:welcome', {socketId: socket.id}););

// RawNode UDP/RUDP
// Handler arguments: (body, response, request)
udp.on('ping', (_body, response) => response.reply({pong: true,time: Date.now()}););

await app.start({host: '0.0.0.0',port: 3000});

const endpoints = app.addresses();

console.log(`⚡ HTTP + WebSocket + TCP + UDP · one port :${endpoints.primary.port}`);

```


under: One coherent ecosystem
Everything serious applications need, we can add  (please check the project files for the source codes of these)
 1. CLI/Console
 2. Unified
 3. Routing (HTTP, Websocket, TCP, UDP)

 1. Test/Faker
 2. config/dotenv/logger/colors
 3. pm

 4. fs/mail/payment/phone
 5. validator/editor
 


For this part (home.rnv): <div class="rn-home-code-tabs" role="tablist" aria-label="RawNode examples">
          <button type="button" class="active" data-code-tab="http" role="tab" aria-selected="true">HTTP</button>
          <button type="button" data-code-tab="rawmongo" role="tab" aria-selected="false">RawMongo</button>
          <button type="button" data-code-tab="reactive" role="tab" aria-selected="false">Reactive</button>
          <button type="button" data-code-tab="live" role="tab" aria-selected="false">Live</button>
          <button type="button" data-code-tab="realtime" role="tab" aria-selected="false">Realtime</button>
        </div>

we can add more tabs expecially for our multiprocol routings (web socket, tcp, and udp)
  ```js
'use strict';

// routes/ws.js
import Ws from '#routes-ws';
import ChatController from '#ws-controllers/ChatController.js';

Ws.namespace('/chat', { name: 'ws.chat.' }, () => {
  Ws.connection([ChatController, 'connected']).name('connected');
  Ws.event('room:join', [ChatController, 'join']).name('room.join').ack('required');
  Ws.event('message:send', [ChatController, 'send']).name('message.send').ack('required');
  Ws.disconnect([ChatController, 'disconnected']).name('disconnected');
});

  ``` 

```js
'use strict';

// routes/tcp.js

import Tcp from '#routes-tcp';
import UserController from '#tcp-controllers/UserController.js';

Tcp.group({ prefix: '/v1', name: 'tcp.v1.' }, () => {
  Tcp.get('/users/:id', [UserController, 'show']).name('users.show').where('id', /^\d+$/);
});

Tcp.event('user:presence', [UserController, 'presence'])
  .name('tcp.user.presence')
  .ack('required');

```

```js
'use strict';

// routes/udp.js
import Udp from '#routes-udp';
import TelemetryController from '#udp-controllers/TelemetryController.js';

Udp.route('ping', [TelemetryController, 'ping'])
  .name('udp.ping')
  .reliability('reliable')
  .response('required');

Udp.group({ prefix: 'device', name: 'udp.device.' }, () => {
  Udp.route(':deviceId.telemetry', [TelemetryController, 'ingest'])
    .name('telemetry.ingest')
    .response('required')
    .maxPayload('64kb');
});

```


Also for this part:  <div class="rn-home-protocol-shell">
      <div>
        <span class="rn-home-kicker">One runtime, every protocol</span>
        <h2>Build the whole system, not just the request handler.</h2>
        <p>Run HTTP, WebSocket, TCP, and UDP services through one application lifecycle and one dependency container.</p>
      </div>
      <div class="rn-home-protocol-list">
        <span><i class="icon-base ti tabler-world-www"></i> HTTP</span>
        <span><i class="icon-base ti tabler-plug-connected"></i> WebSocket</span>
        <span><i class="icon-base ti tabler-arrows-exchange"></i> TCP</span>
        <span><i class="icon-base ti tabler-broadcast"></i> UDP</span>
      </div>
    </div>

    We can either add this or add just complete new section/div for our unified server (rawnode-unified) which is a unified server running TCP, HTTP, Websocket, and UDP on the exact same port and host at the same time. 



Just do the best you can and be as creative as possible. I have also shared with you the source codes correspoing to rawnode-unified, rawnode-console, rawnode-test, rawnode-faker, etc.

```js
import CollectionController from "#controllers/Docs/RawMongo/CollectionController.js";
Router.group({ prefix: "/docs/1.x/rawmongo/collection", as: "docs.v1.x" }, () => {
    Router.get("/", [CollectionController, "index"]).name("docs.v1.x.rawmongo.collection.index");
});
```






```html

   <div class="rn-home-code-card" data-rn-code-demo>
    <div class="rn-home-code-tabs" role="tablist" aria-label="RawNode examples">
        <button type="button" class="active" data-code-tab="http" role="tab" aria-selected="true">
            HTTP
        </button>

        <button type="button" data-code-tab="websocket" role="tab" aria-selected="false">
            Websocket
        </button>
        <button type="button" data-code-tab="tcp" role="tab" aria-selected="false">
            TCP
        </button>

        <button type="button" data-code-tab="udp" role="tab" aria-selected="false">
            UDP
        </button>

        <button type="button" data-code-tab="rawmongo" role="tab" aria-selected="false">
            RawMongo
        </button>
        <button type="button" data-code-tab="reactive" role="tab" aria-selected="false">
            Reactive
        </button>
        <button type="button" data-code-tab="live" role="tab" aria-selected="false">
            Live
        </button>
        <button type="button" data-code-tab="redis" role="tab" aria-selected="false">
            Redis
        </button>
        <button type="button" data-code-tab="rnfs" role="tab" aria-selected="false">
            RNFS
        </button>
        <button type="button" data-code-tab="view" role="tab" aria-selected="false">
            View
        </button>
        <button type="button" data-code-tab="test" role="tab" aria-selected="false">
            Test
        </button>
        <button type="button" data-code-tab="cache" role="tab" aria-selected="false">
            Cache
        </button>
        <button type="button" data-code-tab="pm" role="tab" aria-selected="false">
            PM
        </button>
        <button type="button" data-code-tab="env" role="tab" aria-selected="false">
            Env
        </button>
        <button type="button" data-code-tab="payment" role="tab" aria-selected="false">
            Payment
        </button>
        <button type="button" data-code-tab="mail" role="tab" aria-selected="false">
            Mail
        </button>
        <button type="button" data-code-tab="unified" role="tab" aria-selected="false">
            Unified
        </button>
    </div>

    <div class="rn-home-code-panels">
     <section class="rn-home-code-panel active" data-code-panel="http" role="tabpanel">
    <div class="rn-home-code-meta">
        <span>//routes/web.js</span>
        <button type="button" data-copy-code aria-label="Copy HTTP example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code>
<span class="tok-keyword">import</span> { Router } <span class="tok-keyword">from</span> <span class="tok-string">'#Router'</span>;
<span class="tok-keyword">import</span> CollectionController <span class="tok-keyword">from</span> <span class="tok-string">'#controllers/Docs/RawMongo/CollectionController.js'</span>;

Router.<span class="tok-method">get</span>(<span class="tok-string">'/health'</span>, <span class="tok-keyword">async</span> (req, res) =&gt; {
  <span class="tok-keyword">return</span> res.<span class="tok-method">json</span>({
    ok: <span class="tok-boolean">true</span>,
    runtime: <span class="tok-string">'RawNode'</span>,
  });
}).<span class="tok-method">name</span>(<span class="tok-string">'health'</span>);


Router.<span class="tok-method">group</span>({prefix: <span class="tok-string">'/docs/1.x/rawmongo/collection'</span>,as: <span class="tok-string">'docs.v1.x'</span>,}, () =&gt; {
  Router.<span class="tok-method">get</span>(<span class="tok-string">'/'</span>,[CollectionController, <span class="tok-string">'index'</span>]).<span class="tok-method">name</span>(<span class="tok-string">'docs.v1.x.rawmongo.collection.index'</span>);
});


</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="websocket" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>// routes/ws.js</span>
        <button type="button" data-copy-code aria-label="Copy RawMongo example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">import</span> Ws <span class="tok-keyword">from</span> <span class="tok-string">'#routes-ws'</span>;
<span class="tok-keyword">import</span> ChatController <span class="tok-keyword">from</span> <span class="tok-string">'#ws-controllers/ChatController.js'</span>;

Ws.<span class="tok-method">namespace</span>(<span class="tok-string">'/chat'</span>, { name: <span class="tok-string">'ws.chat.'</span> }, () =&gt; {
  Ws.<span class="tok-method">connection</span>([ChatController, <span class="tok-string">'connected'</span>]).<span class="tok-method">name</span>(<span class="tok-string">'connected'</span>);

  Ws.<span class="tok-method">event</span>(<span class="tok-string">'room:join'</span>, [ChatController, <span class="tok-string">'join'</span>]).<span class="tok-method">name</span>(<span class="tok-string">'room.join'</span>).<span class="tok-method">ack</span>(<span class="tok-string">'required'</span>);

  Ws.<span class="tok-method">event</span>(<span class="tok-string">'message:send'</span>, [ChatController, <span class="tok-string">'send'</span>]).<span class="tok-method">name</span>(<span class="tok-string">'message.send'</span>).<span class="tok-method">ack</span>(<span class="tok-string">'required'</span>);

  Ws.<span class="tok-method">disconnect</span>([ChatController, <span class="tok-string">'disconnected'</span>]).<span class="tok-method">name</span>(<span class="tok-string">'disconnected'</span>);
});</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="tcp" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>//routes/tcp.js</span>
        <button type="button" data-copy-code aria-label="Copy RawMongo example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-string">'use strict'</span>;

<span class="tok-keyword">import</span> Tcp <span class="tok-keyword">from</span> <span class="tok-string">'#routes-tcp'</span>;
<span class="tok-keyword">import</span> UserController <span class="tok-keyword">from</span> <span class="tok-string">'#tcp-controllers/UserController.js'</span>;

Tcp.<span class="tok-method">group</span>({ prefix: <span class="tok-string">'/v1'</span>, name: <span class="tok-string">'tcp.v1.'</span> }, () =&gt; {
  Tcp.<span class="tok-method">get</span>(<span class="tok-string">'/users/:id'</span>, [UserController, <span class="tok-string">'show'</span>]).<span class="tok-method">name</span>(<span class="tok-string">'users.show'</span>).<span class="tok-method">where</span>(<span class="tok-string">'id'</span>, /^\d+$/);
});

Tcp.<span class="tok-method">event</span>(<span class="tok-string">'user:presence'</span>, [UserController, <span class="tok-string">'presence'</span>])
  .<span class="tok-method">name</span>(<span class="tok-string">'tcp.user.presence'</span>)
  .<span class="tok-method">ack</span>(<span class="tok-string">'required'</span>);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="udp" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>//routes/udp.js</span>
        <button type="button" data-copy-code aria-label="Copy RawMongo example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-string">'use strict'</span>;

<span class="tok-keyword">import</span> Udp <span class="tok-keyword">from</span> <span class="tok-string">'#routes-udp'</span>;
<span class="tok-keyword">import</span> TelemetryController <span class="tok-keyword">from</span> <span class="tok-string">'#udp-controllers/TelemetryController.js'</span>;

Udp.<span class="tok-method">route</span>(<span class="tok-string">'ping'</span>, [TelemetryController, <span class="tok-string">'ping'</span>])
  .<span class="tok-method">name</span>(<span class="tok-string">'udp.ping'</span>)
  .<span class="tok-method">reliability</span>(<span class="tok-string">'reliable'</span>)
  .<span class="tok-method">response</span>(<span class="tok-string">'required'</span>);

Udp.<span class="tok-method">group</span>({ prefix: <span class="tok-string">'device'</span>, name: <span class="tok-string">'udp.device.'</span> }, () =&gt; {
  Udp.<span class="tok-method">route</span>(<span class="tok-string">':deviceId.telemetry'</span>, [TelemetryController, <span class="tok-string">'ingest'</span>])
    .<span class="tok-method">name</span>(<span class="tok-string">'telemetry.ingest'</span>)
    .<span class="tok-method">response</span>(<span class="tok-string">'required'</span>)
    .<span class="tok-method">maxPayload</span>(<span class="tok-string">'64kb'</span>);
});</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="rawmongo" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>//app/Models/Product.js</span>
        <button type="button" data-copy-code aria-label="Copy RawMongo example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">import</span> { Model } <span class="tok-keyword">from</span> <span class="tok-string">'#rawmongo'</span>;

<span class="tok-keyword">class</span> <span class="tok-class">Product</span> <span class="tok-keyword">extends</span> Model {
  <span class="tok-keyword">static</span> <span class="tok-keyword">get</span> collectionName() {
    <span class="tok-keyword">return</span> <span class="tok-string">'products'</span>;
  }
}

<span class="tok-keyword">const</span> products = <span class="tok-keyword">await</span> Product
  .<span class="tok-method">query</span>()
  .<span class="tok-method">where</span>(<span class="tok-string">'active'</span>, <span class="tok-boolean">true</span>)
  .<span class="tok-method">take</span>(<span class="tok-number">20</span>)
  .<span class="tok-method">get</span>();</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="reactive" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>//resources/assets/js/app.js</span>
        <button type="button" data-copy-code aria-label="Copy Reactive example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">import</span> { signal, computed } <span class="tok-keyword">from</span> <span class="tok-string">'#reactivity'</span>;
<span class="tok-keyword">import</span> { Router } <span class="tok-keyword">from</span> <span class="tok-string">'#RouteServiceProvider.js'</span>;
<span class="tok-keyword">import</span> DashboardController <span class="tok-keyword">from</span> <span class="tok-string">'#controllers/DashboardController.js'</span>;

<span class="tok-keyword">const</span> count = <span class="tok-method">signal</span>(<span class="tok-number">0</span>);
<span class="tok-keyword">const</span> doubled = <span class="tok-method">computed</span>(() =&gt; count.value * <span class="tok-number">2</span>);

Router.<span class="tok-method">get</span>(<span class="tok-string">'/dashboard'</span>, [DashboardController,<span class="tok-string">'index'</span>]);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="live" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>resources/views/dashboard.rnv</span>
        <button type="button" data-copy-code aria-label="Copy Live example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-comment">&lt;!-- Server-backed component state --&gt;</span>
<span class="tok-tag">&lt;section</span> <span class="tok-attr">class</span>=<span class="tok-string">"dashboard"</span><span class="tok-tag">&gt;</span>
  &#64;live(<span class="tok-string">'RevenueCounter'</span>, {
    period: <span class="tok-string">'today'</span>,
  })
<span class="tok-tag">&lt;/section&gt;</span></code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="redis" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span>//routes/web.js</span>
        <button type="button" data-copy-code aria-label="Copy Live example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">import</span> createClient, { codecs } <span class="tok-keyword">from</span> <span class="tok-string">'#redis'</span>;

<span class="tok-keyword">const</span> redis = <span class="tok-method">createClient</span>({
  url: process.env.REDIS_URL || <span class="tok-string">'redis://127.0.0.1:6379'</span>,
  profile: <span class="tok-string">'enterprise'</span>,
});

<span class="tok-keyword">const</span> cache = redis.<span class="tok-method">namespace</span>(<span class="tok-string">'app'</span>).<span class="tok-method">withCodec</span>(codecs.<span class="tok-method">json</span>());

<span class="tok-keyword">await</span> cache.<span class="tok-method">set</span>(<span class="tok-string">'user:42'</span>,{ name: <span class="tok-string">'Ada'</span> },<span class="tok-string">'EX'</span>,<span class="tok-number">300</span>);

<span class="tok-keyword">const</span> user = <span class="tok-keyword">await</span> cache.<span class="tok-method">get</span>(<span class="tok-string">'user:42'</span>);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="rnfs" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-string">'use strict'</span>;

<span class="tok-comment">// app/storage/files.js</span>

<span class="tok-keyword">import</span> { createRNFS } <span class="tok-keyword">from</span> <span class="tok-string">'#fs'</span>;

<span class="tok-keyword">const</span> storage = <span class="tok-method">createRNFS</span>({
  mounts: {
    local: { driver: <span class="tok-string">'local'</span>, root: <span class="tok-string">'./storage/app'</span> },
  },
});

<span class="tok-keyword">await</span> storage.<span class="tok-method">write</span>(<span class="tok-string">'local://local/docs/readme.txt'</span>,<span class="tok-string">'RawNode FS'</span>);

<span class="tok-keyword">const</span> file = <span class="tok-keyword">await</span> storage.<span class="tok-method">stat</span>(<span class="tok-string">'local://local/docs/readme.txt'</span>);

<span class="tok-keyword">await</span> storage.<span class="tok-method">close</span>();</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="view" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">&lt;!-- resources/views/dashboard/index.rnv · Shared source --&gt;</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code>
<span class="tok-method">&#64;extends</span>(<span class="tok-string">'layouts.app'</span>)

<span class="tok-method">&#64;section</span>(<span class="tok-string">'content'</span>)
  &lt;h1&gt;&#123;&#123; title &#125;&#125;&lt;/h1&gt;

  <span class="tok-keyword">&#64;if</span>(user.active)
    &lt;span class=<span class="tok-string">"badge"</span>&gt;Active&lt;/span&gt;
  <span class="tok-keyword">&#64;endif</span>
<span class="tok-method">&#64;endsection</span></code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="test" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-string">'use strict'</span>;

<span class="tok-keyword">import</span> { describe, test, expect } <span class="tok-keyword">from</span> <span class="tok-string">'#test'</span>;

<span class="tok-keyword">const</span> calculateTotal = (items) =&gt;
  items.<span class="tok-method">reduce</span>((total, item) =&gt; total + item.price * item.quantity, <span class="tok-number">0</span>);

<span class="tok-method">describe</span>(<span class="tok-string">'Cart totals'</span>, () =&gt; {
  <span class="tok-method">test</span>(<span class="tok-string">'calculates the total price'</span>, <span class="tok-keyword">async</span> () =&gt; {
    <span class="tok-keyword">const</span> total = <span class="tok-method">calculateTotal</span>([
      { price: <span class="tok-number">25</span>, quantity: <span class="tok-number">2</span> },
      { price: <span class="tok-number">10</span>, quantity: <span class="tok-number">1</span> },
    ]);

    <span class="tok-method">expect</span>(total).<span class="tok-method">toBe</span>(<span class="tok-number">60</span>);
  });
});</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="cache" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">const</span> cache = app.<span class="tok-method">cache</span>(<span class="tok-string">'app'</span>).<span class="tok-method">tenant</span>(<span class="tok-string">'acme'</span>).<span class="tok-method">namespace</span>(<span class="tok-string">'dashboard'</span>)
  .<span class="tok-method">tags</span>([<span class="tok-string">'analytics'</span>, <span class="tok-string">'realtime'</span>])
  .<span class="tok-method">ttl</span>(<span class="tok-string">'5m'</span>)
  .<span class="tok-method">swr</span>(<span class="tok-string">'1m'</span>);

<span class="tok-keyword">const</span> metrics = <span class="tok-keyword">await</span> cache.<span class="tok-method">remember</span>(<span class="tok-string">'launch-metrics'</span>,<span class="tok-keyword">async</span> () =&gt; Analytics.<span class="tok-method">snapshot</span>());

console.<span class="tok-method">log</span>(<span class="tok-string">`⚡ ${metrics.requests} requests · served at cache speed`</span>);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="pm" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">const</span> pm = app.<span class="tok-method">pm</span>();

<span class="tok-keyword">await</span> pm.<span class="tok-method">start</span>(<span class="tok-string">'rawnode.process.mjs'</span>, {name: <span class="tok-string">'api'</span>,instances: <span class="tok-number">4</span>});

<span class="tok-comment">// Readiness-gated, zero-downtime replacement</span>
<span class="tok-keyword">await</span> pm.<span class="tok-method">reload</span>(<span class="tok-string">'api'</span>);

<span class="tok-keyword">const</span> status = <span class="tok-keyword">await</span> pm.<span class="tok-method">status</span>(<span class="tok-string">'api'</span>);

console.<span class="tok-method">log</span>(<span class="tok-string">`⚡ ${status.activeInstances}/${status.desiredInstances} workers online`</span>);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="env" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">const</span> env = app.<span class="tok-method">dotenv</span>();

<span class="tok-keyword">await</span> env.<span class="tok-method">ready</span>();

<span class="tok-keyword">const</span> runtime = {
  name: env.<span class="tok-method">string</span>(<span class="tok-string">'APP_NAME'</span>, <span class="tok-string">'RawNode'</span>),
  port: env.<span class="tok-method">int</span>(<span class="tok-string">'PORT'</span>, <span class="tok-number">3000</span>),
  secure: env.<span class="tok-method">bool</span>(<span class="tok-string">'APP_SECURE'</span>, <span class="tok-boolean">true</span>),
  timeout: env.<span class="tok-method">duration</span>(<span class="tok-string">'REQUEST_TIMEOUT'</span>, <span class="tok-number">5000</span>),
};

<span class="tok-keyword">const</span> snapshot = env.<span class="tok-method">snapshot</span>();

console.<span class="tok-method">log</span>(<span class="tok-string">`⚡ ${runtime.name} · :${runtime.port} · ${snapshot.size} verified variables`</span>);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="payment" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">const</span> charge = <span class="tok-keyword">await</span> app.<span class="tok-method">payment</span>().<span class="tok-method">execute</span>(<span class="tok-string">'charge'</span>, {
    provider: <span class="tok-string">'stripe'</span>,
    amount: <span class="tok-number">4900</span>,
    currency: <span class="tok-string">'USD'</span>,
    paymentMethod: <span class="tok-string">'pm_visa'</span>,
    idempotencyKey: <span class="tok-string">'order:42'</span>,
    metadata: { orderId: <span class="tok-string">'42'</span> },
  });

console.<span class="tok-method">log</span>(<span class="tok-string">`⚡ ${charge.status} · ${charge.id}`</span>);</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="mail" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">await</span> app
  .<span class="tok-method">mail</span>()
  .<span class="tok-method">providerPolicy</span>(<span class="tok-string">'failover'</span>)
  .<span class="tok-method">from</span>(<span class="tok-string">'hello@rawnode.org'</span>, <span class="tok-string">'RawNode'</span>)
  .<span class="tok-method">to</span>(<span class="tok-string">'ada@example.com'</span>)
  .<span class="tok-method">subject</span>(<span class="tok-string">'Welcome to the future 🚀'</span>)
  .<span class="tok-method">view</span>(<span class="tok-string">'mail.welcome'</span>, { name: <span class="tok-string">'Ada'</span> })
  .<span class="tok-method">tag</span>(<span class="tok-string">'onboarding'</span>)
  .<span class="tok-method">priority</span>(<span class="tok-string">'high'</span>)
  .<span class="tok-method">idempotencyKey</span>(<span class="tok-string">'welcome:user:42'</span>)
  .<span class="tok-method">queue</span>();</code></pre>
</section>

<section class="rn-home-code-panel" data-code-panel="unified" role="tabpanel" hidden>
    <div class="rn-home-code-meta">
        <span class="tok-comment">// tests/unit/cart.test.js</span>
        <button type="button" data-copy-code aria-label="Copy View example">
            <i class="icon-base ti tabler-copy"></i> Copy
        </button>
    </div>
    <pre><code><span class="tok-keyword">import</span> Unified <span class="tok-keyword">from</span> <span class="tok-string">'#unified'</span>;

<span class="tok-keyword">const</span> app = <span class="tok-method">Unified</span>({profile: <span class="tok-string">'production'</span>});

app.<span class="tok-method">get</span>(<span class="tok-string">'/'</span>, (_req, res) =&gt; {res.<span class="tok-method">type</span>(<span class="tok-string">'text/plain'</span>).<span class="tok-method">send</span>(<span class="tok-string">'Hello from RawNode Unified HTTP'</span>);});

<span class="tok-comment">// WebSocket</span>
app.ws.<span class="tok-method">on</span>(<span class="tok-string">'connection'</span>, (socket) =&gt; {
  socket.<span class="tok-method">emit</span>(<span class="tok-string">'server:welcome'</span>, {socketId: socket.id});
});

<span class="tok-comment">// RawNode TCP</span>
app.tcp.<span class="tok-method">on</span>(<span class="tok-string">'connection'</span>, (socket) =&gt; {
  socket.<span class="tok-method">emit</span>(<span class="tok-string">'server:welcome'</span>, {socketId: socket.id});
});

<span class="tok-comment">// RawNode UDP/RUDP</span>
<span class="tok-comment">// Handler arguments: (body, response, request)</span>
app.udp.<span class="tok-method">on</span>(<span class="tok-string">'ping'</span>, (_body, response) =&gt; {
  response.<span class="tok-method">reply</span>({pong: <span class="tok-boolean">true</span>,time: Date.<span class="tok-method">now</span>()});
});

<span class="tok-keyword">await</span> app.<span class="tok-method">start</span>({host: <span class="tok-string">'0.0.0.0'</span>,port: <span class="tok-number">3000</span>});

<span class="tok-keyword">const</span> endpoints = app.<span class="tok-method">addresses</span>();

console.<span class="tok-method">log</span>(<span class="tok-string">`⚡ HTTP + WebSocket + TCP + UDP · one port :${endpoints.primary.port}`</span>);
</code></pre>
</section>

    </div>

```
