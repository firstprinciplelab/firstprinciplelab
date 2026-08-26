According to the July 5, 2026 uploaded frontend files, your latest `live.js` and `rawFetch.js` are ready for a nice usage guide: the Live client keeps tuple protocol compatibility, supports `live_action`, `navigate`, `dispatch_signal`, `join`, `leave`, `live_response`, `ack`, and broadcast events, and it preserves stable component identity, safe action parsing, optional morphing, and SPA interception.  The latest `rawFetch.js` is the enterprise wrapper with reconnects, bounded queues, backpressure events, status, stats, raw send, and zero dependencies. 

Below are examples from simple to advanced.

---

# 1. Minimal browser setup

In your main layout, configure `RawNode.live` **before** loading `live.js`. The current client intentionally merges existing `window.RawNode.live` config instead of clobbering it. 

```html
<script>
  window.RawNode = window.RawNode || {};

  window.RawNode.live = {
    host: window.location.hostname,
    port: window.location.port || 3000,
    transportProtocol: window.location.protocol === "https:" ? "wss" : "ws",
    path: "/live",

    debug: true,

    protocol: {
      version: 2,
      envelope: false
    },

    queue: {
      maxPackets: 1000,
      maxBytes: 2 * 1024 * 1024,
      overflow: "drop-oldest"
    },

    heartbeat: {
      enabled: true,
      intervalMs: 25000,
      timeoutMs: 75000
    },

    spa: {
      enabled: true,
      selector: "a[rawnode-link], a[rawpress-link]"
    }
  };
</script>

<script type="module" src="/assets/js/live.js"></script>
```

The newer config separates `transportProtocol` / `wsProtocol` from the Live protocol object, while `protocol.version` remains the Live protocol version. 

---

# 2. Simple Live counter

## Server component

**File**: `app/Http/Live/Counter.js`

```js
'use strict';

import { LiveComponent } from '#live/src/index.js';

export default class Counter extends LiveComponent {
  static key = 'counter';
  static actions = ['increment', 'decrement', 'reset'];

  state = {
    count: 0
  };

  async mount(props = {}) {
    this.state.count = Number(props.count ?? 0);
  }

  increment() {
    this.state.count++;
  }

  decrement() {
    this.state.count--;
  }

  reset() {
    this.state.count = 0;
  }

  async render() {
    return `
      <div class="card p-4">
        <h3>Counter</h3>

        <p class="display-6">${this.state.count}</p>

        <button class="btn btn-primary" rn-click="increment">
          +
        </button>

        <button class="btn btn-secondary" rn-click="decrement">
          -
        </button>

        <button class="btn btn-outline-danger" rn-click="reset.once">
          Reset
        </button>
      </div>
    `;
  }
}
```

`LiveComponent` supports explicit actions through `static actions`, sync controls, persistence, broadcast settings, `state`, `props`, component identity, and lifecycle methods. 

## View usage

```html
<section>
  @live('counter', { count: 5 })
</section>
```

Or, if calling from a controller/view helper:

```js
return res.render('pages.home', {
  initialCounter: 5
});
```

```html
<div>
  {{ live('counter', { count: initialCounter }) }}
</div>
```

---

# 3. Action modifiers: debounce, throttle, once, prevent, stop

The current client parses action expressions safely and supports modifier semantics for click/submit actions. It also prevents accidental double-fires through a click lock. 

```html
<div raw-live raw-name="counter">
  <button rn-click="increment">
    Normal click
  </button>

  <button rn-click="increment.once">
    Fire only once
  </button>

  <button rn-click="search('shoes').debounce.500ms">
    Debounced search
  </button>

  <button rn-click="refresh.throttle.2s">
    Throttled refresh
  </button>

  <button rn-click="save.prevent.stop">
    Prevent + stop
  </button>
</div>
```

The dashed aliases are supported too:

```html
<button rn-click="increment">+</button>
<button raw-click="increment">+</button>
```

The latest client explicitly checks `rn:click`, `rn-click`, and `raw-click`. 

---

# 4. Two-way input sync with `rn-model`

The client collects model data from the component, dispatches a silent `syncInput` action, supports lazy/defer behavior, and sends typing signals when typing is enabled. 

```js
'use strict';

import { LiveComponent } from '#live/src/index.js';

export default class SearchBox extends LiveComponent {
  static key = 'search-box';
  static actions = ['syncInput', 'search', 'clear'];

  static syncAllow = ['query'];

  state = {
    query: '',
    results: []
  };

  syncInput(field, value) {
    if (field === 'query') {
      this.state.query = String(value || '');
    }
  }

  async search() {
    const q = this.state.query.trim();

    if (!q) {
      this.state.results = [];
      return;
    }

    const products = this.app.collection('products');

    this.state.results = await products
      .find({ name: { $regex: q, $options: 'i' } })
      .limit(10)
      .toArray();
  }

  clear() {
    this.state.query = '';
    this.state.results = [];
  }

  async render() {
    const rows = this.state.results
      .map((p) => `<li>${p.name}</li>`)
      .join('');

    return `
      <div class="search-box">
        <input
          type="search"
          rn-model="query"
          placeholder="Search products..."
          value="${this.state.query}"
        >

        <button rn-click="search.debounce.300ms">
          Search
        </button>

        <button rn-click="clear">
          Clear
        </button>

        <ul>${rows}</ul>
      </div>
    `;
  }
}
```

RawMongo is available through app/container helpers such as `mongo`, `rawmongo`, `mongo.collection`, `app.collection(...)`, `db`, `mongo.db`, `mongo.migrator`, `mongo.health`, and diagnostics bindings. 

---

# 5. Real form submit with validation

The latest client has real submit handling for `form[rn:submit]`, `form[rn-submit]`, and `form[raw-submit]`, and it dispatches the parsed action to the closest `[raw-live]` component. 

## Server component

```js
'use strict';

import { LiveComponent, form, action } from '#live/src/index.js';

export default class ContactForm extends LiveComponent {
  static key = 'contact-form';

  static actions = {
    syncInput: action().public(),
    submit: action().public().rateLimit('10/min')
  };

  static syncAllow = ['contact.name', 'contact.email', 'contact.message'];

  state = {
    contact: {
      name: '',
      email: '',
      message: ''
    },
    saved: false
  };

  syncInput(field, value) {
    if (field.startsWith('contact.')) {
      const key = field.slice('contact.'.length);
      if (key in this.state.contact) {
        this.state.contact[key] = String(value || '');
      }
    }
  }

  async submit() {
    const contact = form(this.state.contact).rules({
      name: 'required|string|min:2',
      email: 'required|email',
      message: 'required|string|min:10'
    });

    if (!contact.validate()) {
      this.state.errors = contact.errors;
      return;
    }

    await this.app.collection('contact_messages').insertOne({
      ...this.state.contact,
      created_at: new Date()
    });

    this.state.saved = true;
    this.state.contact = { name: '', email: '', message: '' };
    this.state.errors = {};
  }

  async render() {
    const e = this.state.errors || {};

    return `
      <form rn-submit.prevent="submit" class="contact-form">
        ${this.state.saved ? `<p class="alert alert-success">Message sent.</p>` : ''}

        <label>Name</label>
        <input rn-model="contact.name" name="name" value="${this.state.contact.name}">
        ${e.name ? `<small class="text-danger">${e.name}</small>` : ''}

        <label>Email</label>
        <input rn-model.lazy="contact.email" name="email" value="${this.state.contact.email}">
        ${e.email ? `<small class="text-danger">${e.email}</small>` : ''}

        <label>Message</label>
        <textarea rn-model="contact.message" name="message">${this.state.contact.message}</textarea>
        ${e.message ? `<small class="text-danger">${e.message}</small>` : ''}

        <button type="submit" rn-loading.class="is-loading">
          Send
        </button>
      </form>
    `;
  }
}
```

`LiveForm` supports `rules()`, `submit()`, `set()`, `get()`, `reset()`, validation errors, touched fields, dirty fields, and JSON serialization.  It currently includes built-in rules such as `required`, `string`, `number`, `email`, `min`, and `max`. 

---

# 6. Loading UX

Your latest `live.js` has a configurable loading block with default class `rn-loading`, default attr `aria-busy`, and target disabling enabled by default. 

```html
<button rn-click="save" rn-loading.class="opacity-50">
  Save
</button>

<button rn-click="deleteItem(123)" rn-loading.attr="disabled">
  Delete
</button>
```

The engine also toggles loading state while actions are pending and cleans stale loading markers after completion/timeout. 

---

# 7. Polling component

The client scans for `rn:poll`, `rn-poll`, and `raw-poll`, then periodically dispatches the specified action while the socket is connected. It can also pause polling when the document is hidden. 

```js
'use strict';

import { LiveComponent } from '#live/src/index.js';

export default class InventoryBadge extends LiveComponent {
  static key = 'inventory-badge';
  static actions = ['refresh'];

  state = {
    lowStockCount: 0
  };

  async mount() {
    await this.refresh();
  }

  async refresh() {
    this.state.lowStockCount = await this.app
      .collection('products')
      .countDocuments({ stock: { $lte: 5 } });
  }

  async render() {
    return `
      <div rn-poll.10s="refresh" class="badge bg-warning">
        Low stock: ${this.state.lowStockCount}
      </div>
    `;
  }
}
```

---

# 8. Lazy load / visible component

The client supports visibility/intersection directives through `rn:visible`, `rn-visible`, `rn:intersect`, `rn-intersect`, and `raw-intersect`. It uses `IntersectionObserver` when available and can fall back to immediate dispatch. 

```js
'use strict';

import { LiveComponent } from '#live/src/index.js';

export default class DashboardStats extends LiveComponent {
  static key = 'dashboard-stats';
  static actions = ['load'];

  state = {
    loaded: false,
    totalUsers: 0,
    ordersToday: 0
  };

  async load() {
    const users = this.app.collection('users');
    const orders = this.app.collection('orders');

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    this.state.totalUsers = await users.countDocuments({});
    this.state.ordersToday = await orders.countDocuments({
      created_at: { $gte: today }
    });

    this.state.loaded = true;
  }

  async render() {
    if (!this.state.loaded) {
      return `
        <section rn-visible.once="load" class="stats-placeholder">
          Loading dashboard stats...
        </section>
      `;
    }

    return `
      <section class="stats-grid">
        <article>Total users: ${this.state.totalUsers}</article>
        <article>Orders today: ${this.state.ordersToday}</article>
      </section>
    `;
  }
}
```

---

# 9. SPA navigation

The Live client intercepts same-origin links only when SPA mode is enabled, avoids modifier-key clicks, skips downloads, respects non-`_self` targets, and falls back to normal navigation if the socket is disconnected. 

```html
<nav>
  <a rawnode-link href="/dashboard">Dashboard</a>
  <a rawnode-link href="/products">Products</a>
  <a rawnode-link href="/orders">Orders</a>

  <!-- Normal browser navigation because target is _blank -->
  <a href="https://example.com" target="_blank" rel="noopener">
    External
  </a>

  <!-- Normal browser download -->
  <a href="/reports/export.csv" download>
    Download CSV
  </a>
</nav>
```

Programmatic navigation:

```js
window.RawNode.navigate('/dashboard', { pushState: true });
```

The public API exposes `RawNode.navigate`, `RawNode.emit`, `RawNode.signal`, `RawNode.broadcast`, `RawNode.connectionState`, `RawNode.notifications`, `RawNode.scan`, `RawNode.use`, `RawNode.middleware`, `RawNode.call`, `RawNode.reconnect`, `RawNode.setToken`, `RawNode.stats`, and `RawNode.flushQueue`. 

---

# 10. Programmatic Live action from JavaScript

```html
<div id="cart-live">
  @live('cart-summary')
</div>

<script type="module">
  document.querySelector('#apply-coupon').addEventListener('click', async () => {
    await window.RawNode.call('#cart-live [raw-live]', 'applyCoupon', ['VIP20']);
  });
</script>
```

Another useful pattern:

```js
window.RawNode.middleware((ctx) => {
  console.debug('[Live action]', {
    component: ctx.component?.getAttribute?.('raw-name'),
    method: ctx.method,
    params: ctx.params
  });

  return true;
});
```

You can block an action client-side:

```js
window.RawNode.middleware((ctx) => {
  if (ctx.method === 'deleteProduct') {
    return confirm('Delete this product?');
  }

  return true;
});
```

---

# 11. Plugin example

```js
window.RawNode.use({
  name: 'live-debug-logger',

  install(engine) {
    document.addEventListener('raw:after-update', (event) => {
      console.log('[Live updated]', event.detail);
    });

    document.addEventListener('raw:live:action', (event) => {
      console.log('[Live action]', event.detail);
    });
  }
});
```

The latest client dispatches lifecycle update events such as `raw:updated` and `raw:after-update` after component updates. 

---

# 12. Raw WebSocket usage with `rawFetch.js`

Use this when you want low-level WS access outside the Live component system.

```js
import { WebSocketClient } from '/assets/js/rawFetch.js';

const ws = new WebSocketClient('ws://localhost:3000/live', {
  reconnect: true,
  reconnectDelay: 500,
  maxReconnectDelay: 5000,

  queue: {
    maxPackets: 500,
    maxBytes: 512 * 1024,
    overflow: 'drop-oldest'
  }
});

ws.on('open', () => {
  console.log('connected');
  ws.emit('ping', { t: Date.now() });
});

ws.on('message', (packet) => {
  console.log('packet:', packet);
});

ws.on('backpressure', (info) => {
  console.warn('backpressure:', info.reason, info);
});

ws.on('drain', (info) => {
  console.log('queue drained:', info);
});

ws.on('state', (state) => {
  console.log('state:', state);
});

ws.connect();

console.log(ws.status());
console.log(ws.stats());
```

The enterprise wrapper supports bounded queues, backpressure events, `send`, `rawSend`, tuple-style `emit(event, data)`, `ping`, `status()`, `stats()`, `reconnect()`, `disconnect()`, and `destroy()`.  

---

# 13. Room join, private room, and typing/broadcast signal

```js
window.RawNode.join('public.orders');
window.RawNode.private('user.123');

window.RawNode.signal('public.orders', 'orders.filtering', {
  field: 'status',
  value: 'paid'
});

window.RawNode.broadcast('toast', {
  title: 'Updated',
  body: 'Order list refreshed'
});
```

Your Live config supports public, tenant, and private room patterns, with tenant/private presence enabled and private rooms marked encrypted in policy config. 

---

# 14. Persistent room state component

Use this for collaborative counters, room dashboards, carts, shared editors, or POS screens.

```js
'use strict';

import { LiveComponent, action } from '#live/src/index.js';

export default class RoomCart extends LiveComponent {
  static key = 'room-cart';

  static actions = {
    add: action().public(),
    remove: action().public(),
    clear: action().public()
  };

  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'cart';
  static persistFields = ['items', 'rev'];
  static persistRevField = 'rev';

  static shouldBroadcast = true;
  static broadcastRoom = null;
  static broadcastFields = ['items', 'rev'];

  state = {
    items: [],
    rev: 0
  };

  add(productId, name, price) {
    this.state.items.push({
      productId,
      name,
      price: Number(price || 0),
      qty: 1
    });

    this.state.rev++;
  }

  remove(productId) {
    this.state.items = this.state.items.filter((item) => item.productId !== productId);
    this.state.rev++;
  }

  clear() {
    this.state.items = [];
    this.state.rev++;
  }

  async render() {
    const rows = this.state.items.map((item) => `
      <li>
        ${item.name} — $${item.price}
        <button rn-click="remove('${item.productId}')">Remove</button>
      </li>
    `).join('');

    return `
      <section>
        <h3>Shared cart</h3>
        <ul>${rows}</ul>
        <button rn-click="clear">Clear</button>
      </section>
    `;
  }
}
```

`LiveComponent` includes persistence controls such as `shouldPersist`, `persistKey`, `persistScope`, lock settings, revision field, persist fields, plus broadcast controls such as `shouldBroadcast`, `broadcastRoom`, and `broadcastFields`.  The runtime can broadcast a `live:update` with HTML, data, checksum, snapshot, and signature when broadcasting is allowed. 

---

# 15. Product table with RawMongo

## Model

**File**: `app/Models/Product.js`

```js
'use strict';

import { Model } from '#rawmongo';

export default class Product extends Model {
  static collection = 'products';

  static schema = {
    name: 'string',
    sku: 'string',
    price: 'number',
    stock: 'number',
    active: 'boolean'
  };
}
```

This matches the generator style in your console module: generated RawMongo models import `Model` from `#rawmongo`, define `static collection`, and may define `static schema`. 

## Live component

```js
'use strict';

import { LiveComponent, action } from '#live/src/index.js';

export default class ProductTable extends LiveComponent {
  static key = 'product-table';

  static actions = {
    syncInput: action().public(),
    search: action().public().rateLimit('30/min'),
    toggleActive: action().auth().can('products.update')
  };

  static syncAllow = ['filters.q', 'filters.active'];

  state = {
    filters: {
      q: '',
      active: ''
    },
    products: []
  };

  async mount() {
    await this.search();
  }

  syncInput(field, value) {
    if (field === 'filters.q') this.state.filters.q = String(value || '');
    if (field === 'filters.active') this.state.filters.active = String(value || '');
  }

  async search() {
    const query = {};

    if (this.state.filters.q) {
      query.name = { $regex: this.state.filters.q, $options: 'i' };
    }

    if (this.state.filters.active === 'yes') query.active = true;
    if (this.state.filters.active === 'no') query.active = false;

    this.state.products = await this.app
      .collection('products')
      .find(query)
      .sort({ name: 1 })
      .limit(25)
      .toArray();
  }

  async toggleActive(id) {
    const products = this.app.collection('products');

    const product = await products.findOne({ _id: id });
    if (!product) return;

    await products.updateOne(
      { _id: id },
      { $set: { active: !product.active, updated_at: new Date() } }
    );

    await this.search();
  }

  async render() {
    const rows = this.state.products.map((p) => `
      <tr>
        <td>${p.name}</td>
        <td>${p.sku || ''}</td>
        <td>${p.stock ?? 0}</td>
        <td>${p.active ? 'Active' : 'Inactive'}</td>
        <td>
          <button rn-click="toggleActive('${p._id}')">
            Toggle
          </button>
        </td>
      </tr>
    `).join('');

    return `
      <section>
        <div class="filters">
          <input
            rn-model="filters.q"
            placeholder="Search products..."
            value="${this.state.filters.q}"
          >

          <select rn-model.lazy="filters.active">
            <option value="">All</option>
            <option value="yes" ${this.state.filters.active === 'yes' ? 'selected' : ''}>Active</option>
            <option value="no" ${this.state.filters.active === 'no' ? 'selected' : ''}>Inactive</option>
          </select>

          <button rn-click="search.debounce.250ms">Search</button>
        </div>

        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>SKU</th>
              <th>Stock</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </section>
    `;
  }
}
```

The RawMongo provider wires `Model.setClient`, sets the configured DB name, and exposes app helpers such as `app.collection(name)`, `app.db(name)`, `app.mongo()`, and `app.rawmongo()`. 

---

# 16. Authenticated Live actions with policy-style exposure

```js
'use strict';

import { LiveComponent, action } from '#live/src/index.js';

export default class AdminUserToggle extends LiveComponent {
  static key = 'admin-user-toggle';

  static actions = {
    deactivate: action()
      .auth()
      .can('users.deactivate')
      .rateLimit('20/min')
  };

  state = {
    userId: null,
    status: null
  };

  async mount(props = {}) {
    this.state.userId = props.userId;
    await this.reload();
  }

  async reload() {
    const users = this.app.collection('users');
    const user = await users.findOne({ _id: this.state.userId });
    this.state.status = user?.active ? 'active' : 'inactive';
  }

  async deactivate() {
    await this.app.collection('users').updateOne(
      { _id: this.state.userId },
      { $set: { active: false, updated_at: new Date() } }
    );

    await this.reload();

    this.dispatchBrowserEvent('toast', {
      title: 'User deactivated',
      body: 'The user account is now inactive.'
    });
  }

  async render() {
    return `
      <div>
        <p>Status: ${this.state.status}</p>
        <button rn-click="deactivate" class="btn btn-danger">
          Deactivate
        </button>
      </div>
    `;
  }
}
```

The action policy API supports `public()`, `private()`, `auth()`, `can()`, `middleware()`, `rateLimit()`, `validate()`, and `do()`. 

---

# 17. Live component with browser events

```js
'use strict';

import { LiveComponent } from '#live/src/index.js';

export default class ToastDemo extends LiveComponent {
  static key = 'toast-demo';
  static actions = ['notify'];

  notify() {
    this.dispatchBrowserEvent('notification', {
      title: 'Hello from RawNode Live',
      body: 'This came from a server-side Live action.',
      icon: '/favicon.ico'
    });
  }

  async render() {
    return `
      <button rn-click="notify">
        Notify me
      </button>
    `;
  }
}
```

Client-side listener:

```js
document.addEventListener('notification', (event) => {
  console.log('Notification payload:', event.detail);
});
```

The runtime response includes collected browser events alongside HTML, data, checksum, snapshot, and signature. 

---

# 18. Diagnostics and runtime health

Browser-side:

```js
console.table(window.RawNode.stats());
console.log(window.RawNode.connectionState());

window.RawNode.reconnect();
window.RawNode.flushQueue();
```

Server-side:

```js
const live = app.resolve('live');

console.log(live.health());
console.log(live.manifest());
```

`LiveRuntime.manifest()` returns metadata including env, uptime, protocol, components, rooms, and metrics; `health()` reports secret configuration, component count, room count, and limits. 

---

# 19. Full advanced example: live POS cart

```js
'use strict';

import { LiveComponent, action } from '#live/src/index.js';

export default class PosCart extends LiveComponent {
  static key = 'pos-cart';

  static actions = {
    syncInput: action().public(),
    searchProducts: action().public().rateLimit('60/min'),
    addProduct: action().public(),
    removeProduct: action().public(),
    checkout: action().auth().can('orders.create')
  };

  static syncAllow = ['search'];

  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'pos-cart';
  static persistFields = ['search', 'results', 'cart', 'rev'];
  static persistRevField = 'rev';

  static shouldBroadcast = true;
  static broadcastFields = ['cart', 'rev'];

  state = {
    search: '',
    results: [],
    cart: [],
    rev: 0,
    message: ''
  };

  syncInput(field, value) {
    if (field === 'search') this.state.search = String(value || '');
  }

  async searchProducts() {
    const q = this.state.search.trim();

    if (!q) {
      this.state.results = [];
      return;
    }

    this.state.results = await this.app.collection('products')
      .find({
        active: true,
        $or: [
          { name: { $regex: q, $options: 'i' } },
          { sku: { $regex: q, $options: 'i' } }
        ]
      })
      .limit(8)
      .toArray();
  }

  addProduct(id) {
    const product = this.state.results.find((p) => String(p._id) === String(id));
    if (!product) return;

    const existing = this.state.cart.find((item) => String(item.id) === String(id));

    if (existing) {
      existing.qty++;
    } else {
      this.state.cart.push({
        id: String(product._id),
        name: product.name,
        price: Number(product.price || 0),
        qty: 1
      });
    }

    this.state.rev++;
  }

  removeProduct(id) {
    this.state.cart = this.state.cart.filter((item) => item.id !== String(id));
    this.state.rev++;
  }

  async checkout() {
    if (!this.state.cart.length) {
      this.state.message = 'Cart is empty.';
      return;
    }

    const subtotal = this.state.cart.reduce((sum, item) => {
      return sum + item.price * item.qty;
    }, 0);

    await this.app.collection('orders').insertOne({
      items: this.state.cart,
      subtotal,
      status: 'paid',
      created_at: new Date()
    });

    this.state.cart = [];
    this.state.results = [];
    this.state.search = '';
    this.state.rev++;
    this.state.message = 'Order completed.';

    this.dispatchBrowserEvent('toast', {
      title: 'Order completed',
      body: `Total: $${subtotal.toFixed(2)}`
    });
  }

  async render() {
    const resultRows = this.state.results.map((p) => `
      <li>
        <strong>${p.name}</strong>
        <span>$${Number(p.price || 0).toFixed(2)}</span>
        <button rn-click="addProduct('${p._id}')">Add</button>
      </li>
    `).join('');

    const cartRows = this.state.cart.map((item) => `
      <li>
        ${item.qty} × ${item.name}
        <strong>$${(item.qty * item.price).toFixed(2)}</strong>
        <button rn-click="removeProduct('${item.id}')">Remove</button>
      </li>
    `).join('');

    const total = this.state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);

    return `
      <section class="pos-cart" rn-poll.30s="searchProducts">
        ${this.state.message ? `<p class="alert alert-info">${this.state.message}</p>` : ''}

        <div class="search">
          <input
            rn-model="search"
            placeholder="Scan SKU or search..."
            value="${this.state.search}"
          >

          <button rn-click="searchProducts.debounce.200ms">
            Search
          </button>
        </div>

        <ul class="results">
          ${resultRows}
        </ul>

        <hr>

        <h3>Cart</h3>
        <ul class="cart">
          ${cartRows}
        </ul>

        <p>Total: <strong>$${total.toFixed(2)}</strong></p>

        <button rn-click="checkout" rn-loading.class="is-loading">
          Checkout
        </button>
      </section>
    `;
  }
}
```

This combines explicit actions, RawMongo collections, `rn-model`, debounced actions, polling, room persistence, broadcast updates, browser events, and authenticated checkout.

---

# 20. Recommended command workflow

```bash
raw live:install
raw make:live Counter
raw make:model Product --validator --observer --events
raw live:publish-assets --clean
raw live:list
raw live:doctor
raw live:manifest
raw live:bench pos-cart checkout --duration=30s
```

Your console generator already creates RawMongo models with `static collection` and optional validator/factory hooks, and it includes Live-related commands in the upgraded console layer. 

---

## Practical conventions I’d use

Use `rn-click`, `rn-submit`, and `rn-model` in app code because they are HTML-friendly, but keep `rn:click`, `rn:submit`, and `rn:model` supported for backward compatibility. Use `raw-click` / `raw-submit` only when you want the directive to look framework-specific instead of Live-specific.

Use `static actions = { save: action().auth().can('...') }` for serious apps, not just arrays. Use `static syncAllow` on every component with inputs. Use RawMongo through `this.app.collection(...)` inside Live components unless the component needs model-specific behavior. Use room persistence only when state needs to survive reconnects, cross-tabs, or collaboration.
