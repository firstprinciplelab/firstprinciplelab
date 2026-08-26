# Enterprise Multi-Tenant Operations Workspace

**Source-verified** · **Test-verified** · **Executed in this response** · **Enterprise** · **External infrastructure required** · **Real-browser validation required**

**Coverage:** Complete Application B

## Purpose

Provides a complete tenant-isolated operations workspace integrating Live with Auth, Access, Session, Redis state, Events, Cache, FS upload finalization, diagnostics, and SDSPA.

## Level

Enterprise

## Runtime

RawNode framework; browser; WebSocket; SDSPA; Redis; Auth; Access; Session; Validator; FS; Events

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout. A real Redis service is required only for deployment validation; the package test uses the included deterministic command-compatible test double. Production execution requires the current Auth, Session, Access, and tenant-resolution providers.

## Directory Structure

```text
enterprise-workspace/
├── .env.example
├── app/Http/Live/ActivityTimeline.js
├── app/Http/Live/AdminDiagnostics.js
├── app/Http/Live/FileAttachmentPanel.js
├── app/Http/Live/IncidentBoard.js
├── app/Http/Live/Middleware/EnforceWorkspacePolicy.js
├── app/Http/Live/SupportRoom.js
├── app/Http/Live/TenantDashboard.js
├── app/Http/Live/TenantLiveComponent.js
├── config/importmap.js
├── config/live.js
├── config/sdspa.js
├── resources/assets/js/enterprise-workspace.js
├── resources/views/layouts/live/app.rnv
├── resources/views/live/enterprise/activity-timeline.rnv
├── resources/views/live/enterprise/attachments.rnv
├── resources/views/live/enterprise/dashboard.rnv
├── resources/views/live/enterprise/diagnostics.rnv
├── resources/views/live/enterprise/incident-board.rnv
├── resources/views/live/enterprise/support-room.rnv
├── routes/web.js
├── tests/enterprise.test.js
```

## Complete Files

**File**: `examples/live/enterprise-workspace/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=production
APP_DEBUG=false
APP_KEY=${RAWNODE_APP_KEY}
LIVE_SECRET=${APP_KEY}
LIVE_TRACE=false
LIVE_EXPLICIT_ACTIONS=true
LIVE_STATE_DRIVER=redis
LIVE_STATE_PREFIX=rawnode:live:state:
LIVE_CLUSTER_ENABLED=true
LIVE_CLUSTER_CHANNEL=rawnode:live
LIVE_INTERNAL_ROUTES=false
LIVE_HEALTH_ROUTE=true
LIVE_METRICS_ROUTE=true
REDIS_HOST=127.0.0.1
SDSPA_ENABLED=true
SDSPA_FAIL_FAST=true
SDSPA_MODULES_REQUIRED=true
FS_TENANCY_ENABLED=true
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/ActivityTimeline.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class ActivityTimeline extends TenantLiveComponent {
  static key = 'activity-timeline'; static view = 'live.enterprise.activity-timeline'; static explicitActions = true;
  static actions = { refresh: action().auth().can('operations.view').middleware(EnforceWorkspacePolicy) };
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.activity`; await super.mount({ tenantId, events: [] }); }
  async refresh() { const store = this.service('events.store', false); this.state.events = store?.read ? await store.read({ tenantId: this.state.tenantId, limit: 100 }) : []; }
}
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/AdminDiagnostics.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class AdminDiagnostics extends TenantLiveComponent {
  static key = 'admin-diagnostics'; static view = 'live.enterprise.diagnostics'; static explicitActions = true;
  static actions = { refresh: action().auth().can('operations.diagnostics').middleware(EnforceWorkspacePolicy) };
  async mount(props = {}) { const tenantId = this.tenantId(props); await super.mount({ tenantId, diagnostics: null }); }
  refresh() {
    const live = this.service('live');
    this.state.diagnostics = { runtime: live.snapshot?.() || null, metrics: this.service('live.metrics', false)?.snapshot?.() || null, rooms: this.service('live.rooms', false)?.snapshot?.() || null };
  }
}
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/FileAttachmentPanel.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class FileAttachmentPanel extends TenantLiveComponent {
  static key = 'file-attachment-panel'; static view = 'live.enterprise.attachments'; static explicitActions = true;
  static actions = { finalizeUpload: action().auth().can('attachments.create').middleware(EnforceWorkspacePolicy).validate(([record]) => record && typeof record === 'object') };
  async mount(props = {}) { const tenantId = this.tenantId(props); await super.mount({ tenantId, attachments: [] }); }
  async finalizeUpload(record) {
    const safe = { id: String(record.id || ''), name: String(record.name || '').slice(0, 255), uri: String(record.uri || ''), size: Number(record.size || 0) };
    if (!safe.id || !safe.uri) throw Object.assign(new Error('Upload finalization record is invalid.'), { code: 'LIVE_UPLOAD_FINALIZE_RECORD_INVALID', status: 422 });
    this.state.attachments.push(safe);
    await this.service('events', false)?.dispatch?.('attachment.created', { tenantId: this.state.tenantId, attachment: safe });
  }
}
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/IncidentBoard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class IncidentBoard extends TenantLiveComponent {
  static key = 'incident-board'; static view = 'live.enterprise.incident-board'; static explicitActions = true;
  static actions = { open: action().auth().can('incidents.create').middleware(EnforceWorkspacePolicy).validate(([title]) => typeof title === 'string' && title.trim().length > 0), acknowledge: action().auth().can('incidents.update').middleware(EnforceWorkspacePolicy), resolve: action().auth().can('incidents.resolve').middleware(EnforceWorkspacePolicy) };
  static shouldPersist = true; static persistScope = 'room'; static persistKey = 'rawnode:live:enterprise:incidents'; static persistFields = ['incidents'];
  static shouldBroadcast = true; static broadcastFields = ['incidents'];
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.incidents`; await super.mount({ tenantId, incidents: [] }); }
  async open(title) { const incident = { id: `inc-${Date.now()}`, title: String(title).trim().slice(0, 160), status: 'open', createdAt: new Date().toISOString() }; this.state.incidents.unshift(incident); await this.service('events', false)?.dispatch?.('incident.opened', { tenantId: this.state.tenantId, incident }); }
  acknowledge(id) { const item = this.state.incidents.find((entry) => entry.id === String(id)); if (item) item.status = 'acknowledged'; }
  resolve(id) { const item = this.state.incidents.find((entry) => entry.id === String(id)); if (item) item.status = 'resolved'; }
}
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/Middleware/EnforceWorkspacePolicy.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export class EnforceWorkspacePolicy {
  async handle(context, next) {
    const user = context.identity?.user || context.connection?.meta?.user || null;
    const tenantId = String(context.identity?.tenantId || context.component?.ctx?.tenantId || '');
    if (!user) throw Object.assign(new Error('Authentication required.'), { code: 'LIVE_AUTH_REQUIRED', status: 401 });
    if (!tenantId) throw Object.assign(new Error('Tenant context required.'), { code: 'LIVE_TENANT_REQUIRED', status: 403 });
    const definition = context.component?.constructor?.actions?.[context.action] || null;
    if (definition?.ability) {
      const access = context.app?.resolve?.('access');
      const allowed = await access?.can?.(user, definition.ability, context.component, { tenantId, action: context.action });
      if (allowed !== true) throw Object.assign(new Error('Ability denied.'), { code: 'LIVE_ABILITY_DENIED', status: 403 });
    }
    return await next();
  }
}
export default EnforceWorkspacePolicy;
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/SupportRoom.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class SupportRoom extends TenantLiveComponent {
  static key = 'support-room'; static view = 'live.enterprise.support-room'; static explicitActions = true;
  static actions = { send: action().auth().can('support.message').middleware(EnforceWorkspacePolicy).validate(([message]) => typeof message === 'string' && message.trim().length > 0) };
  static shouldPersist = true; static persistScope = 'room'; static persistKey = 'rawnode:live:enterprise:support'; static persistFields = ['messages'];
  static shouldBroadcast = true; static broadcastFields = ['messages'];
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.support`; await super.mount({ tenantId, messages: [] }); }
  send(message) { const userId = this.ctx?.userHash || 'authenticated-user'; this.state.messages.push({ id: `msg-${Date.now()}`, userId, message: String(message).trim().slice(0, 1000), at: new Date().toISOString() }); this.state.messages = this.state.messages.slice(-100); }
}
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/TenantDashboard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class TenantDashboard extends TenantLiveComponent {
  static key = 'tenant-dashboard'; static view = 'live.enterprise.dashboard'; static explicitActions = true;
  static actions = { refresh: action().auth().can('operations.view').middleware(EnforceWorkspacePolicy) };
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.dashboard`; await super.mount({ tenantId, summary: {}, refreshedAt: null }); }
  async refresh() {
    const cache = this.service('cache', false);
    const summary = await cache?.get?.(`tenant:${this.state.tenantId}:operations-summary`);
    this.state.summary = summary || { incidents: 0, responders: 0, services: 0 };
    this.state.refreshedAt = new Date().toISOString();
  }
}
```
**File**: `examples/live/enterprise-workspace/app/Http/Live/TenantLiveComponent.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent } from '#live';
export default class TenantLiveComponent extends LiveComponent {
  tenantId(props = {}) {
    const value = this.ctx?.tenantId || props.tenantId;
    const tenantId = value == null ? '' : String(value).trim();
    if (!tenantId) throw Object.assign(new Error('Tenant context required.'), { code: 'LIVE_TENANT_REQUIRED', status: 403 });
    return tenantId;
  }
  tenantRoom(suffix) { return `tenant.${this.state.tenantId}.${String(suffix).replace(/[^A-Za-z0-9._-]/g, '_')}`; }
  service(key, required = true) {
    const value = this.app?.resolve?.(key) ?? null;
    if (!value && required) throw Object.assign(new Error(`Required service is unavailable: ${key}`), { code: 'LIVE_SERVICE_UNAVAILABLE', status: 503 });
    return value;
  }
}
```
**File**: `examples/live/enterprise-workspace/config/importmap.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

// config/importmap.js
// RawNode browser import map. This file is consumed by ViewServiceProvider and
// rendered with @importmap before the first <script type="module">.

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};


const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};

const csv = (name, fallback = []) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return Array.from(new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean)));
};

const deepFreeze = (value) => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
};

/**
 * Browser-facing module aliases.
 *
 * Native import maps use trailing-slash prefix mappings, not `*` wildcards:
 *   "#router/": "/assets/js/reactive/router/"
 *
 * The ImportMapManager also normalizes legacy `/*` entries in compatibility
 * mode, but this canonical map uses native syntax directly.
 */
export const imports = deepFreeze({
  '#reactivity': '/assets/js/reactive/libs/reactivity.js',
  '#rawnode': '/assets/js/reactive/libs/rawnode.js',
  '#html': '/assets/js/reactive/libs/html.js',
  '#domx': '/assets/js/reactive/libs/domx.js',
  '#dom': '/assets/js/reactive/libs/dom.js',
  '#view': '/assets/js/reactive/renderer/view.js',
  '#helpers': '/assets/js/reactive/libs/helpers.js',
  '#raw-fetch': '/assets/js/reactive/libs/raw-fetch.js',
  '#ws-client': '/assets/js/reactive/libs/ws/client.js',

  // Existing spelling/casing compatibility.
  '#rawfetch': '/assets/js/reactive/libs/raw-fetch.js',
  '#wsclient': '/assets/js/reactive/libs/ws/client.js',
  '#rawFetch': '/assets/js/reactive/libs/raw-fetch.js',
  '#wsClient': '/assets/js/reactive/libs/ws/client.js',

  '#resource': '/assets/js/reactive/libs/resource.js',
  '#observer': '/assets/js/reactive/libs/observer.js',
  '#cache': '/assets/js/reactive/libs/cache.js',
  '#create-cache': '/assets/js/reactive/libs/create-cache.js',
  '#live-sync-cache': '/assets/js/reactive/libs/live-sync-cache.js',
  '#storage': '/assets/js/reactive/libs/storage.js',
  '#persistenceidb': '/assets/js/reactive/libs/persistenceidb.js',
  '#offline-queue': '/assets/js/reactive/libs/offline-queue.js',
  '#directive': '/assets/js/reactive/libs/directive.js',
  '#bindings': '/assets/js/reactive/libs/bindings.js',
  '#directive-on-bind': '/assets/js/reactive/libs/directive-on-bind.js',
  '#effect-shim': '/assets/js/reactive/libs/effect-shim.js',
  '#css': '/assets/js/reactive/libs/css.js',

  '#rawnode-css': '/assets/js/rawnode-css-reactive/index.js',
  '#rawnode-css/': '/assets/js/rawnode-css-reactive/',
  '#lib/': '/assets/js/reactive/libs/',
  '#libs/': '/assets/js/reactive/libs/',

  '#router': '/assets/js/reactive/router/index.js',
  '#router/': '/assets/js/reactive/router/',

  '#Router': '/assets/js/reactive/providers/RouteServiceProvider.js',
  '#provider/': '/assets/js/reactive/providers/',

  '#components': '/assets/js/reactive/components/index.js',
  '#components/': '/assets/js/reactive/components/',

  '#component': '/assets/js/reactive/component/index.js',
  '#component/': '/assets/js/reactive/component/',

  // Canonical class-based client component and optional Live bridge surfaces.
  '#reactive/component': '/assets/js/reactive/component/index.js',
  '#reactive/component/': '/assets/js/reactive/component/',

  '#reactive/component/client': '/assets/js/reactive/component/client/index.js',

  '#reactive/components': '/assets/js/reactive/components/index.js',
  '#reactive/components/': '/assets/js/reactive/components/',
  '#reactive/live': '/assets/js/reactive/live/index.js',
  '#reactive/live/': '/assets/js/reactive/live/',
  '#reactive/live/client': '/assets/js/reactive/live/index.js',
  '#reactive/testing': '/assets/js/reactive/testing/index.js',
  '#reactive-components': '/assets/js/app/components/reactive/index.js',
  '#reactive-components/': '/assets/js/app/components/reactive/',

  '#core': '/assets/js/reactive/libs/core.js',
  '#core/': '/assets/js/reactive/core/',

  '#cores': '/assets/js/reactive/core/index.js',
  '#cores/': '/assets/js/reactive/core/',

  '#utils': '/assets/js/reactive/libs/utils/index.js',
  '#utils/': '/assets/js/reactive/utils/',

  '#plugins': '/assets/js/reactive/plugins/index.js',
  '#plugins/': '/assets/js/reactive/plugins/',

  '#compiler/': '/assets/js/reactive/compiler/',
  '#parser/': '/assets/js/reactive/parser/',

  '#renderer': '/assets/js/reactive/renderer/view.js',
  '#renderer/': '/assets/js/reactive/renderer/',
  '#view/': '/assets/js/reactive/renderer/',

  '#data': '/assets/js/reactive/data/index.js',
  '#data/': '/assets/js/reactive/data/',

  '#pages': '/assets/js/reactive/pages/index.js',
  '#pages/': '/assets/js/reactive/pages/',

  '#live': '/assets/js/reactive/live/index.js',
  '#live/': '/assets/js/reactive/live/',

  '#rendering': '/assets/js/reactive/rendering/index.js',
  '#rendering/': '/assets/js/reactive/rendering/',

  '#runtime': '/assets/js/reactive/runtime/index.js',
  '#runtime/': '/assets/js/reactive/runtime/',

  '#scheduler': '/assets/js/reactive/scheduler/index.js',
  '#scheduler/': '/assets/js/reactive/scheduler/',

  '#observability': '/assets/js/reactive/observability/index.js',
  '#observability/': '/assets/js/reactive/observability/',

  '#lifecycle': '/assets/js/reactive/lifecycle/index.js',
  '#lifecycle/': '/assets/js/reactive/lifecycle/',

  '#hydration': '/assets/js/reactive/hydration/index.js',
  '#hydration/': '/assets/js/reactive/hydration/',

  '#diagnostics': '/assets/js/reactive/diagnostics/index.js',
  '#diagnostics/': '/assets/js/reactive/diagnostics/',

  '#assets': '/assets/js/reactive/assets/index.js',
  '#assets/': '/assets/js/reactive/assets/',

  '#compact': '/assets/js/reactive/compact/index.js',
  '#compact/': '/assets/js/reactive/compact/',

  '#security': '/assets/js/reactive/security/index.js',
  '#security/': '/assets/js/reactive/security/',

  '#ssr': '/assets/js/reactive/ssr/index.js',
  '#ssr/': '/assets/js/reactive/ssr/',

  '#testing': '/assets/js/reactive/testing/index.js',
  '#testing/': '/assets/js/reactive/testing/',

  '#rws': '/assets/js/reactive/libs/ws/index.js',
  '#rws/': '/assets/js/reactive/libs/ws/',

  // Canonical RawNode browser WebSocket client. The target exports
  // RawSocketClient, connect(), io(), routing APIs, and a default export.
  '#ws': '/assets/js/rawnode-ws/client/index.js',
  '#rawsocket-client': '/assets/js/rawnode-ws/client/index.js',

  // RawNode Live vNext canonical client modules. `#live` remains reserved for
  // the existing Reactive Live bridge; these aliases avoid that collision.
  '#rawnode-live': '/assets/js/live/transport/LiveClientTransport.js',
  '#rawnode-live/': '/assets/js/live/',
  '#rawnode-live-protocol': '/assets/js/live/protocol/LiveProtocolClient.js',
  '#rawnode-live-browser': '/assets/js/live/browser/index.js',
  '#rawnode-live/browser': '/assets/js/live/browser/index.js',
  '#directives': '/assets/js/reactive/directives/directives.js',
  '#reactive-live-dom': '/assets/js/reactive/live/liveDomAdapter.js',

  '#ws-client-routing': '/assets/js/rawnode-ws/client/routing/index.js',
  '#ws-client-routing/': '/assets/js/rawnode-ws/client/routing/',

  '#websocket-client': '/assets/js/reactive/libs/websocket-client.js',
  '#raw-socket-client': '/assets/js/reactive/libs/raw-socket-client.js',
  '#socket': '/assets/js/reactive/libs/socket.js',
  '#cache-observer': '/assets/js/reactive/libs/cache-observer.js',
  '#defer-dom': '/assets/js/reactive/libs/defer-dom.js',
  '#forms': '/assets/js/reactive/libs/forms.js',
  '#morph-defer': '/assets/js/reactive/libs/morph-defer.js',
  '#profile': '/assets/js/reactive/libs/profile.js',

  '#controller': '/assets/js/app/controllers/index.js',
  '#controller/': '/assets/js/app/controllers/',
  '#models/': '/assets/js/app/models/',
  '#providers/': '/assets/js/app/providers/',
  '#events/': '/assets/js/app/events/',
  '#listeners/': '/assets/js/app/listeners/',
  '#middlewares/': '/assets/js/app/middlewares/',
  '#repositories/': '/assets/js/app/repositories/',
  '#services/': '/assets/js/app/services/',
});

export const scopes = deepFreeze({
  // Example tenant/application override:
  // '/admin/': {
  //   '#controller/': '/assets/js/admin/controllers/',
  // },
});

export const resources = deepFreeze({
  // Optional metadata used by @importmapPreload / importmap_preload().
  // '#ws': {
  //   integrity: process.env.IMPORTMAP_WS_INTEGRITY,
  //   crossorigin: 'anonymous',
  //   fetchpriority: 'high',
  // },
});

const production = ['production', 'prod'].includes(
  String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase(),
);

const configuration = {
  schemaVersion: 1,
  enabled: process.env.IMPORTMAP_ENABLED !== 'false',
  profile: process.env.IMPORTMAP_PROFILE || (production ? 'production' : 'compat'),
  buildId: process.env.APP_BUILD_ID || process.env.ASSET_VERSION || null,
  baseUrl: process.env.APP_URL || 'http://rawnode.local/',

  imports,
  scopes,
  resources,
  preload: csv('IMPORTMAP_PRELOAD', []),

  security: {
    sameOrigin: bool('IMPORTMAP_SAME_ORIGIN', true),
    requireHttpsExternal: bool('IMPORTMAP_REQUIRE_HTTPS', production),
    normalizeLegacyWildcards: bool('IMPORTMAP_NORMALIZE_WILDCARDS', true),
    allowProtocolRelative: bool('IMPORTMAP_ALLOW_PROTOCOL_RELATIVE', false),
    allowBlob: bool('IMPORTMAP_ALLOW_BLOB', false),
    allowedOrigins: csv('IMPORTMAP_ALLOWED_ORIGINS', []),
    allowedPrefixes: csv('IMPORTMAP_ALLOWED_PREFIXES', ['/assets/']),
    deniedSpecifiers: csv('IMPORTMAP_DENIED_SPECIFIERS', []),
    deniedTargets: csv('IMPORTMAP_DENIED_TARGETS', []),
    maxImports: int('IMPORTMAP_MAX_IMPORTS', 4096, 1, 100_000),
    maxScopes: int('IMPORTMAP_MAX_SCOPES', 256, 0, 10_000),
    maxEntriesPerScope: int('IMPORTMAP_MAX_SCOPE_IMPORTS', 2048, 1, 100_000),
    maxJsonBytes: int('IMPORTMAP_MAX_BYTES', 1024 * 1024, 1024, 64 * 1024 * 1024),
    invalidEntry: process.env.IMPORTMAP_INVALID_ENTRY || (production ? 'throw' : 'warn'),
  },

  rendering: {
    id: process.env.IMPORTMAP_SCRIPT_ID || 'rawnode-importmap',
    once: process.env.IMPORTMAP_RENDER_ONCE !== 'false',
    pretty: bool('IMPORTMAP_PRETTY', !production),
    dataAttributes: process.env.IMPORTMAP_DATA_ATTRIBUTES !== 'false',
  },

  diagnostics: {
    enabled: process.env.IMPORTMAP_DIAGNOSTICS !== 'false',
    failFast: bool('IMPORTMAP_FAIL_FAST', production),
    require: csv('IMPORTMAP_REQUIRE', ['#ws', '#reactivity']),
    endpoint: {
      enabled: bool('IMPORTMAP_ENDPOINT', false),
      path: process.env.IMPORTMAP_ENDPOINT_PATH || '/__rnv__/importmap.json',
      cacheControl: process.env.IMPORTMAP_ENDPOINT_CACHE_CONTROL || (
        production
          ? 'public, max-age=300, must-revalidate'
          : 'no-store'
      ),
    },
  },
};

/**
 * Dual-shape compatibility:
 * - `config('importmap.#ws')` keeps working.
 * - `config('importmap.imports.#ws')` is the canonical enterprise path.
 */
export default deepFreeze({
  ...imports,
  ...configuration,
});
```
**File**: `examples/live/enterprise-workspace/config/live.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
// config/live.js


const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

export default {
  secret: process.env.LIVE_SECRET || process.env.RAWNODE_LIVE_SECRET || process.env.APP_KEY,
  // Optional rotation:
  // keys: [
  //   { id: '2026-07-primary', secret: process.env.LIVE_KEY_2026_07, primary: true },
  //   { id: '2026-06-old', secret: process.env.LIVE_KEY_2026_06 },
  // ],

  trace: bool('LIVE_TRACE', false),
  defaultRoom: process.env.LIVE_DEFAULT_ROOM || 'general',
  spaTarget: process.env.LIVE_SPA_TARGET || '#app',

  protocol: {
    version: 3,
    minimumVersion: 1,
    supportedVersions: [3, 2, 1],
    tupleCompatibility: true,
  },

  limits: {
    maxPacketBytes: process.env.LIVE_MAX_PACKET_BYTES || '512kb',
    maxActionPayloadBytes: process.env.LIVE_MAX_ACTION_BYTES || '256kb',
    maxHtmlBytes: process.env.LIVE_MAX_HTML_BYTES || '2mb',
    maxParams: int('LIVE_MAX_PARAMS', 32),
    maxEvents: int('LIVE_MAX_EVENTS', 64),
    snapshotTtlMs: int('LIVE_SNAPSHOT_TTL_MS', 30 * 60 * 1000),
  },

  actions: {
    explicit: bool('LIVE_EXPLICIT_ACTIONS', process.env.NODE_ENV === 'production'),
    timeoutMs: int('LIVE_ACTION_TIMEOUT_MS', 30_000),
  },

  security: {
    bindComponentInstance: bool('LIVE_BIND_COMPONENT_INSTANCE', true),
    requireIdentityScope: bool('LIVE_REQUIRE_IDENTITY_SCOPE', false),
    clockSkewMs: int('LIVE_CLOCK_SKEW_MS', 30_000),
  },

  navigation: {
    sameOrigin: true,
    allowedPrefixes: ['/', '/dashboard', '/docs'],
    deny: ['/admin/impersonate'],
  },

  rooms: {
    defaultAllow: bool('LIVE_ROOMS_DEFAULT_ALLOW', process.env.NODE_ENV !== 'production'),
    rooms: {
      'public.**': { presence: false },
      'tenant.{tenantId}.**': { presence: true },
      'private.{userId}.**': { presence: true, encrypted: true },
    },
  },

  state: {
    driver: process.env.LIVE_STATE_DRIVER || (process.env.REDIS_HOST ? 'redis' : 'memory'),
    prefix: process.env.LIVE_STATE_PREFIX || 'rawnode:live:state:',
    lockTtlMs: int('LIVE_STATE_LOCK_TTL_MS', 15_000),
    lockWaitMs: int('LIVE_STATE_LOCK_WAIT_MS', 10_000),
    maxHistory: int('LIVE_STATE_HISTORY', 10),
  },

  metrics: {
    enabled: process.env.LIVE_METRICS !== 'false',
    prefix: process.env.LIVE_METRICS_PREFIX || 'rawnode_live',
    historyLimit: int('LIVE_METRICS_HISTORY', 512),
  },

  idempotency: {
    maxEntries: int('LIVE_IDEMPOTENCY_MAX', 10_000),
    ttlMs: int('LIVE_IDEMPOTENCY_TTL_MS', 30 * 60 * 1000),
  },

  delivery: {
    maxEntries: int('LIVE_DELIVERY_MAX_ENTRIES', 10_000),
    ttlMs: int('LIVE_DELIVERY_TTL_MS', 30 * 60 * 1000),
    maxResultBytes: process.env.LIVE_DELIVERY_MAX_RESULT_BYTES || '2mb',
  },

  scheduler: {
    maxConcurrent: int('LIVE_SCHEDULER_MAX_CONCURRENT', 64),
    maxQueued: int('LIVE_SCHEDULER_MAX_QUEUED', 2_048),
    maxQueuedPerKey: int('LIVE_SCHEDULER_MAX_PER_COMPONENT', 128),
    defaultTimeoutMs: int('LIVE_ACTION_TIMEOUT_MS', 30_000),
  },

  batching: {
    enabled: bool('LIVE_BATCHING_ENABLED', true),
    maxActions: int('LIVE_BATCH_MAX_ACTIONS', 64),
    maxBytes: process.env.LIVE_BATCH_MAX_BYTES || '256kb',
    maxConcurrency: int('LIVE_BATCH_MAX_CONCURRENCY', 16),
  },

  browser: {
    ownership: { defaultOwner: process.env.LIVE_BROWSER_DEFAULT_OWNER || 'live' },
    patches: {
      maxHtmlBytes: int('LIVE_BROWSER_MAX_HTML_BYTES', 2 * 1024 * 1024),
      timeoutMs: int('LIVE_BROWSER_PATCH_TIMEOUT_MS', 15_000),
    },
    domState: {
      maxControls: int('LIVE_BROWSER_MAX_CONTROLS', 2_000),
      preserveScroll: bool('LIVE_BROWSER_PRESERVE_SCROLL', true),
    },
    transitions: {
      enabled: bool('LIVE_BROWSER_TRANSITIONS', true),
      timeoutMs: int('LIVE_BROWSER_TRANSITION_TIMEOUT_MS', 1_000),
    },
    commands: {
      maxCommands: int('LIVE_BROWSER_COMMANDS_MAX', 256),
      maxCommandsPerBatch: int('LIVE_BROWSER_COMMAND_BATCH_MAX', 64),
      maxPayloadBytes: int('LIVE_BROWSER_COMMAND_BYTES', 256 * 1024),
      timeoutMs: int('LIVE_BROWSER_COMMAND_TIMEOUT_MS', 5_000),
    },
    batching: {
      maxActions: int('LIVE_BROWSER_BATCH_MAX_ACTIONS', 64),
      maxBytes: int('LIVE_BROWSER_BATCH_BYTES', 256 * 1024),
      flushMode: process.env.LIVE_BROWSER_BATCH_FLUSH || 'microtask',
    },
    streams: {
      maxOperations: int('LIVE_BROWSER_STREAM_MAX_OPERATIONS', 1_000),
      maxHtmlBytes: int('LIVE_BROWSER_STREAM_HTML_BYTES', 2 * 1024 * 1024),
    },
    optimistic: {
      maxTransactions: int('LIVE_BROWSER_OPTIMISTIC_MAX', 1_000),
      timeoutMs: int('LIVE_BROWSER_OPTIMISTIC_TIMEOUT_MS', 30_000),
    },
    offline: {
      storageKey: process.env.LIVE_BROWSER_OFFLINE_KEY || 'rawnode.live.offline.v4',
      maxEntries: int('LIVE_BROWSER_OFFLINE_MAX', 1_000),
      maxBytes: int('LIVE_BROWSER_OFFLINE_BYTES', 2 * 1024 * 1024),
      ttlMs: int('LIVE_BROWSER_OFFLINE_TTL_MS', 24 * 60 * 60_000),
    },
    tabs: {
      channelName: process.env.LIVE_BROWSER_TAB_CHANNEL || 'rawnode.live.v4',
      heartbeatMs: int('LIVE_BROWSER_TAB_HEARTBEAT_MS', 2_000),
      leaseMs: int('LIVE_BROWSER_TAB_LEASE_MS', 7_000),
      claimTtlMs: int('LIVE_BROWSER_TAB_CLAIM_TTL_MS', 60_000),
    },
    uploads: {
      negotiateEndpoint: process.env.LIVE_UPLOAD_NEGOTIATE_ENDPOINT || '/__live/uploads/negotiate',
      finalizeEndpoint: process.env.LIVE_UPLOAD_FINALIZE_ENDPOINT || '/__live/uploads/finalize',
      maxFiles: int('LIVE_UPLOAD_MAX_FILES', 16),
      maxFileBytes: int('LIVE_UPLOAD_MAX_FILE_BYTES', 100 * 1024 * 1024),
      chunkBytes: int('LIVE_UPLOAD_CHUNK_BYTES', 5 * 1024 * 1024),
      timeoutMs: int('LIVE_UPLOAD_TIMEOUT_MS', 120_000),
    },
    diagnostics: {
      enabled: process.env.LIVE_BROWSER_METRICS !== 'false',
      historyLimit: int('LIVE_BROWSER_HISTORY_LIMIT', 512),
    },
  },

  resume: {
    maxEntries: int('LIVE_RESUME_MAX_ENTRIES', 20_000),
    ttlMs: int('LIVE_RESUME_TTL_MS', 5 * 60 * 1000),
  },

  components: {
    autoRegister: undefined,
    paths: ['app/Http/Live', 'app/Live'],
    recursive: true,
    aliases: true,
    naming: 'kebab',
  },

  pages: {
    enabled: bool('LIVE_PAGES_ENABLED', true),

    // Full-page Live layout, used by Router.live('/counter', Counter).
    layout: process.env.LIVE_PAGE_LAYOUT || 'layouts.live.app',

    // SDSPA Live layout, used by Router.liveSpa('/counter', Counter) or Router.live(..., { sdspa: true }).
    spaLayout: process.env.LIVE_PAGE_SPA_LAYOUT || 'layouts.live.spa',

    defaultMode: process.env.LIVE_PAGE_MODE || 'page', // page | sdspa
    target: process.env.LIVE_PAGE_TARGET || process.env.LIVE_SPA_TARGET || '#app',
    layoutTarget: process.env.LIVE_PAGE_LAYOUT_TARGET || '#rn-layout',
    layoutOnSpa: bool('LIVE_PAGE_LAYOUT_ON_SPA', true),
    morph: bool('LIVE_PAGE_MORPH', true),
    preserveScroll: bool('LIVE_PAGE_PRESERVE_SCROLL', true),
    titleStrategy: process.env.LIVE_PAGE_TITLE_STRATEGY || 'server',
    regions: process.env.LIVE_PAGE_REGIONS
      ? process.env.LIVE_PAGE_REGIONS.split(',').map((s) => s.trim()).filter(Boolean)
      : [],

    script: process.env.LIVE_CLIENT_SCRIPT || '/assets/js/live.js',
    adapterScript: process.env.LIVE_PAGE_ADAPTER_SCRIPT || '/assets/js/rawnode-live-page.js',
    sdspaScript: process.env.LIVE_PAGE_SDSPA_SCRIPT || '/assets/js/rawnode-sdspa.js',
    stylesheet: process.env.LIVE_PAGE_STYLESHEET || '/assets/css/rawnode-live-page.css',

    assets: {
      enabled: bool('LIVE_PAGE_ASSETS', true),
      autoStyles: bool('LIVE_PAGE_AUTO_STYLES', true),
      autoScripts: bool('LIVE_PAGE_AUTO_SCRIPTS', true),
      reloadScripts: bool('LIVE_PAGE_RELOAD_SCRIPTS', true),
      failFast: bool('LIVE_PAGE_ASSET_FAIL_FAST', false),
    },

    client: {
      debug: bool('LIVE_CLIENT_DEBUG', bool('LIVE_TRACE', false)),
      // Follow the canonical WebSocket mount unless Live is explicitly
      // assigned a different upgrade path.
      wsPath: process.env.LIVE_CLIENT_WS_PATH || process.env.WS_PATH || '/',
      authMode: process.env.LIVE_CLIENT_AUTH_MODE || 'cookie',
      security: {
        tokenInUrl: bool('LIVE_CLIENT_TOKEN_IN_URL', false),
        includeCookiePayload: bool('LIVE_CLIENT_COOKIE_PAYLOAD', false),
      },
      spaNavigation: bool('LIVE_CLIENT_SPA_NAVIGATION', true),
      actionTimeoutMs: int('LIVE_CLIENT_ACTION_TIMEOUT_MS', 15000),
      clickLockMs: int('LIVE_CLIENT_CLICK_LOCK_MS', 300),
    },
  },
};
```
**File**: `examples/live/enterprise-workspace/config/sdspa.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

const bool = (name, fallback) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled']
    .includes(String(value).trim().toLowerCase());
};

const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

export default {
  enabled: bool('SDSPA_ENABLED', true),
  target: '#app',
  layoutTarget: '#rn-docs-layout',

  // Server-rendered Markdown should be replaced cleanly, then enhanced.
  morph: false,
  preserveScroll: true,
  titleStrategy: 'server',
  regions: ['#layout-menu'],

  middleware: [],

  protocol: {
    version: 2,
    acceptedHeader: true,
    manifest: true,
  },

  lifecycle: {
    modulesRequired: bool('SDSPA_MODULES_REQUIRED', true),
    unmountTimeoutMs: int('SDSPA_UNMOUNT_TIMEOUT_MS', 5000),
    mountTimeoutMs: int('SDSPA_MOUNT_TIMEOUT_MS', 15000),
  },

  assets: {
    waitForStyles: true,
    waitForCriticalImages: true,
    styleTimeoutMs: int('SDSPA_STYLE_TIMEOUT_MS', 10000),
    scriptTimeoutMs: int('SDSPA_SCRIPT_TIMEOUT_MS', 15000),
    imageTimeoutMs: int('SDSPA_IMAGE_TIMEOUT_MS', 10000),
    failFast: bool('SDSPA_ASSET_FAIL_FAST', true),
    allowInlineScripts: bool('SDSPA_ALLOW_INLINE_SCRIPTS', false),
  },

  trace: {
    enabled: bool('SDSPA_TRACE', false),
    console: bool('SDSPA_TRACE_CONSOLE', false),
    historyLimit: int('SDSPA_TRACE_HISTORY', 50),
  },
};
```
**File**: `examples/live/enterprise-workspace/resources/assets/js/enterprise-workspace.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
const RawNode = globalThis.RawNode;
const diagnosticsButton = document.querySelector('[data-enterprise-browser-diagnostics]');
if (diagnosticsButton && RawNode?.browserStats) {
  const handler = () => console.table(RawNode.browserStats());
  diagnosticsButton.addEventListener('click', handler);
  document.addEventListener('raw:before-navigate', () => diagnosticsButton.removeEventListener('click', handler), { once: true });
}
```
**File**: `examples/live/enterprise-workspace/resources/views/layouts/live/app.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<!doctype html>
<!-- resouces/views/layouts/live/app.rnv -->
<html
  lang="en"
  class="layout-navbar-fixed layout-menu-fixed layout-compact rn-live-html"
  dir="ltr"
  data-skin="default"
  data-bs-theme="light"
  data-assets-path="../../assets/"
  data-template="vertical-menu-template"
  data-rn-live-page="full">
  <head>
    <meta charset="utf-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0" />
    <meta name="csrf-token" content="{{ csrfToken || csrf || '' }}" data-rn-head />
    <meta name="rawnode-live-page" content="full" data-rn-head />
    <meta name="robots" content="noindex, nofollow" />
    <title>{{ page?.title || title || appName || 'Mama Africa VIP Live' }}</title>

    <meta name="description" content="" />

    <!-- Favicon -->
    <link rel="icon" type="image/x-icon" href="{{asset('img/favicon/favicon.ico')}}" />

    <!-- Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&ampdisplay=swap"
      rel="stylesheet" />

    <link rel="stylesheet" href="{{asset('vendor/fonts/iconify-icons.css')}}" />

    <script src="{{asset('vendor/libs/@algolia/autocomplete-js.js')}}"></script>

    <!-- Core CSS -->
    <!-- build:css assets/vendor/css/theme.css  -->

    <link rel="stylesheet" href="{{asset('vendor/libs/node-waves/node-waves.css')}}" />

    <link rel="stylesheet" href="{{asset('vendor/libs/pickr/pickr-themes.css')}}" />

    <link rel="stylesheet" href="{{asset('vendor/css/core.css')}}" />
    <link rel="stylesheet" href="{{asset('css/demo.css')}}" />

    @importmap
    @importmapPreload(['#reactivity', '#ws', '#rawnode-live/browser'])

    <!-- Vendors CSS -->
     @yield('vendorstyle')

    <!-- Page CSS -->
    @yield('pagestyle')
    <link rel="stylesheet" href="{{asset('css/rawnode-live-page.css')}}" data-rn-head />
    {!! head || '' !!}
    <!-- Helpers -->
    <script src="{{asset('vendor/js/helpers.js')}}"></script>
    <!--! Template customizer & Theme config files MUST be included after core stylesheets and helpers.js in the <head> section -->

    <!--? Template customizer: To hide customizer set displayCustomizer value false in config.js.  -->
    <script src="{{asset('vendor/js/template-customizer.js')}}"></script>

    <!--? Config:  Mandatory theme config file contain global vars & default theme options, Set your preferred theme option in this file.  -->

    <script src="{{asset('js/config.js')}}"></script>
  </head>

  <body data-rn-live-body data-rn-live-page="full">
    <a class="rn-skip-link" href="#app">Skip to Live content</a>
    <div id="rn-live-announcer" class="visually-hidden" aria-live="polite" aria-atomic="true"></div>
    <!-- Layout wrapper -->
    <div id="rn-layout" class="layout-wrapper layout-content-navbar" data-rn-layout="layouts.live.app" data-rn-live-layout>
      <div class="layout-container">
        <!-- Menu -->

        <aside id="layout-menu" class="layout-menu menu-vertical menu" data-rn-live-region="sidebar" data-rn-sdspa-region="sidebar">
          <div class="app-brand demo ">
            <a href="index.html" class="app-brand-link">
              <span class="app-brand-logo demo">
                <span class="text-primary">
                  <svg width="32" height="22" viewBox="0 0 32 22" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path
                      fill-rule="evenodd"
                      clip-rule="evenodd"
                      d="M0.00172773 0V6.85398C0.00172773 6.85398 -0.133178 9.01207 1.98092 10.8388L13.6912 21.9964L19.7809 21.9181L18.8042 9.88248L16.4951 7.17289L9.23799 0H0.00172773Z"
                      fill="currentColor" />
                    <path
                      opacity="0.06"
                      fill-rule="evenodd"
                      clip-rule="evenodd"
                      d="M7.69824 16.4364L12.5199 3.23696L16.5541 7.25596L7.69824 16.4364Z"
                      fill="#161616" />
                    <path
                      opacity="0.06"
                      fill-rule="evenodd"
                      clip-rule="evenodd"
                      d="M8.07751 15.9175L13.9419 4.63989L16.5849 7.28475L8.07751 15.9175Z"
                      fill="#161616" />
                    <path
                      fill-rule="evenodd"
                      clip-rule="evenodd"
                      d="M7.77295 16.3566L23.6563 0H32V6.88383C32 6.88383 31.8262 9.17836 30.6591 10.4057L19.7824 22H13.6938L7.77295 16.3566Z"
                      fill="currentColor" />
                  </svg>
                </span>
              </span>
              <span class="app-brand-text demo menu-text fw-bold ms-3">Mama Africa</span>
            </a>

            <a href="javascript:void(0);" class="layout-menu-toggle menu-link text-large ms-auto">
              <i class="icon-base ti menu-toggle-icon d-none d-xl-block"></i>
              <i class="icon-base ti tabler-x d-block d-xl-none"></i>
            </a>
          </div>

          <div class="menu-inner-shadow"></div>

          @include('partials.sidebar-nav')
        </aside>

        <div class="menu-mobile-toggler d-xl-none rounded-1">
          <a href="javascript:void(0);" class="layout-menu-toggle menu-link text-large text-bg-secondary p-2 rounded-1">
            <i class="ti tabler-menu icon-base"></i>
            <i class="ti tabler-chevron-right icon-base"></i>
          </a>
        </div>
        <!-- / Menu -->

        <!-- Layout container -->
        <div class="layout-page">
          <!-- Navbar -->

          <nav
            class="layout-navbar container-xxl navbar-detached navbar navbar-expand-xl align-items-center bg-navbar-theme"
            id="layout-navbar" data-rn-live-region="navbar" data-rn-sdspa-region="navbar">
            <div class="layout-menu-toggle navbar-nav align-items-xl-center me-3 me-xl-0   d-xl-none ">
              <a class="nav-item nav-link px-0 me-xl-6" href="javascript:void(0)">
                <i class="icon-base ti tabler-menu-2 icon-md"></i>
              </a>
            </div>

            <div class="navbar-nav-right d-flex align-items-center justify-content-end" id="navbar-collapse">
              <!-- Search -->
              <div class="navbar-nav align-items-center">
                <div class="nav-item navbar-search-wrapper px-md-0 px-2 mb-0">
                  <a class="nav-item nav-link search-toggler d-flex align-items-center px-0" href="javascript:void(0);">
                    <span class="d-inline-block text-body-secondary fw-normal" id="autocomplete"></span>
                  </a>
                </div>
              </div>

              <!-- /Search -->

              <ul class="navbar-nav flex-row align-items-center ms-md-auto">
                <li class="nav-item dropdown-language dropdown me-2 me-xl-0">
                  <a class="nav-link dropdown-toggle hide-arrow" href="javascript:void(0);" data-bs-toggle="dropdown">
                    <i class="icon-base ti tabler-language icon-22px text-heading"></i>
                  </a>
                  <ul class="dropdown-menu dropdown-menu-end">
                    <li>
                      <a class="dropdown-item" href="javascript:void(0);" data-language="en" data-text-direction="ltr">
                        <span>English</span>
                      </a>
                    </li>
                    <li>
                      <a class="dropdown-item" href="javascript:void(0);" data-language="fr" data-text-direction="ltr">
                        <span>French</span>
                      </a>
                    </li>
                    <li>
                      <a class="dropdown-item" href="javascript:void(0);" data-language="ar" data-text-direction="rtl">
                        <span>Arabic</span>
                      </a>
                    </li>
                    <li>
                      <a class="dropdown-item" href="javascript:void(0);" data-language="de" data-text-direction="ltr">
                        <span>German</span>
                      </a>
                    </li>
                  </ul>
                </li>
                <!--/ Language -->

                <!-- Style Switcher -->
                <li class="nav-item dropdown">
                  <a
                    class="nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill"
                    id="nav-theme"
                    href="javascript:void(0);"
                    data-bs-toggle="dropdown">
                    <i class="icon-base ti tabler-sun icon-22px theme-icon-active text-heading"></i>
                    <span class="d-none ms-2" id="nav-theme-text">Toggle theme</span>
                  </a>
                  <ul class="dropdown-menu dropdown-menu-end" aria-labelledby="nav-theme-text">
                    <li>
                      <button
                        type="button"
                        class="dropdown-item align-items-center active"
                        data-bs-theme-value="light"
                        aria-pressed="false">
                        <span><i class="icon-base ti tabler-sun icon-22px me-3" data-icon="sun"></i>Light</span>
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        class="dropdown-item align-items-center"
                        data-bs-theme-value="dark"
                        aria-pressed="true">
                        <span
                          ><i class="icon-base ti tabler-moon-stars icon-22px me-3" data-icon="moon-stars"></i
                          >Dark</span
                        >
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        class="dropdown-item align-items-center"
                        data-bs-theme-value="system"
                        aria-pressed="false">
                        <span
                          ><i
                            class="icon-base ti tabler-device-desktop-analytics icon-22px me-3"
                            data-icon="device-desktop-analytics"></i
                          >System</span
                        >
                      </button>
                    </li>
                  </ul>
                </li>


                <li class="nav-item d-none d-md-flex align-items-center me-2 rn-live-status-wrapper">
                  <span class="badge rounded-pill bg-label-primary rn-live-status" data-rn-live-status="cold" aria-live="polite">Live</span>
                </li>

                <!-- User -->
                @include('partials.user-dropdown')
                <!--/ User -->
              </ul>
            </div>
          </nav>

          <!-- / Navbar -->

          <!-- Content wrapper -->
          <div class="content-wrapper">
            <!-- Content -->
            <main id="app" class="container-xxl flex-grow-1 container-p-y rn-live-main" data-rn-live-target data-rn-sdspa-target tabindex="-1">
              @yield('content')
              {!! slot || $slot || '' !!}
            </main>
            <!-- / Content -->

            <!-- Footer -->
            <footer class="content-footer footer bg-footer-theme">
              <div class="container-xxl">
                <div
                  class="footer-container d-flex align-items-center justify-content-between py-4 flex-md-row flex-column">
                  <div class="text-body">
                    &#169;
                    <script>
                      document.write(new Date().getFullYear());
                    </script>
                    , made with ❤️ by <a href="https://rawnode.org" target="_blank" class="footer-link">RawNode LLC</a>
                  </div>
                  {{-- <div class="d-none d-lg-inline-block">
                    <a href="https://themeforest.net/licenses/standard" class="footer-link me-4" target="_blank"
                      >License</a
                    >
                    <a href="https://themeforest.net/user/pixinvent/portfolio" target="_blank" class="footer-link me-4"
                      >More Themes</a
                    >

                    <a
                      href="https://demos.pixinvent.com/vuexy-html-admin-template/documentation/"
                      target="_blank"
                      class="footer-link me-4"
                      >Documentation</a
                    >

                    <a href="https://pixinvent.ticksy.com/" target="_blank" class="footer-link d-none d-sm-inline-block"
                      >Support</a
                    >
                  </div> --}}
                </div>
              </div>
            </footer>
            <!-- / Footer -->

            <div class="content-backdrop fade"></div>
          </div>
          <!-- Content wrapper -->
        </div>
        <!-- / Layout page -->
      </div>

      <!-- Overlay -->
      <div class="layout-overlay layout-menu-toggle"></div>

      <!-- Drag Target Area To SlideIn Menu On Small Screens -->
      <div class="drag-target"></div>
    </div>
    <!-- / Layout wrapper -->

    <!-- Core JS -->
    <!-- build:js assets/vendor/js/theme.js  -->

    <script src="{{asset('vendor/libs/jquery/jquery.js')}}"></script>

    <script src="{{asset('vendor/libs/popper/popper.js')}}"></script>
    <script src="{{asset('vendor/js/bootstrap.js')}}"></script>
    <script src="{{asset('vendor/libs/node-waves/node-waves.js')}}"></script>

    <script src="{{asset('vendor/libs/pickr/pickr.js')}}"></script>

    <script src="{{asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.js')}}"></script>

    <script src="{{asset('vendor/libs/hammer/hammer.js')}}"></script>

    <script src="{{asset('vendor/libs/i18n/i18n.js')}}"></script>

    <script src="{{asset('vendor/js/menu.js')}}"></script>

    <!-- endbuild -->

    <!-- Vendors JS -->
    @yield('vendorscript')
    <!-- Main JS -->

    <script src="{{asset('js/main.js')}}"></script>
    <script src="{{asset('js/sidebar-active.js')}}" type="module"></script>

    <script type="application/json" id="rn-runtime-config">
      {
        "app": {
          "name": "Mama Africa VIP",
          "layout": "layouts.live.app"
        },
        "vuexy": {
          "activeMenuSelector": "#layout-menu .menu-link[href]",
          "appTarget": "#app",
          "progressTarget": "#rn-sdspa-progress",
          "announcerTarget": "#rn-sdspa-announcer"
        },
        "sdspa": {
          "enabled": false,
          "target": "#app",
          "layoutTarget": "#rn-layout",
          "morph": true,
          "preserveScroll": true,
          "titleStrategy": "server",
          "head": {
            "enabled": true,
            "attr": "data-rn-head",
            "manageAttr": "data-rn-spa-head",
            "allowInlineScripts": false
          },
          "navigation": {
            "interceptLinks": false,
            "interceptForms": false,
            "sameOrigin": true,
            "allowedPrefixes": ["/"],
            "deny": ["/__live", "/__internal", "/api"]
          },
          "history": {
            "enabled": true,
            "restoreOnPop": true
          },
          "scroll": {
            "restore": true,
            "topOnNavigate": true
          },
          "client": {
            "autoStart": false
          }
        },
        "live": {
          "path": "/ws",
          "debug": false,
          "protocol": {
            "version": 3,
            "supportedVersions": [3, 2, 1],
            "envelope": false
          },
          "spa": {
            "enabled": false
          },
          "browser": {
            "enabled": true,
            "ownership": { "defaultOwner": "live" },
            "patches": { "preserveState": true },
            "transitions": { "enabled": true },
            "batching": { "flushMode": "microtask" },
            "offline": { "enabled": true },
            "tabs": { "enabled": true },
            "diagnostics": { "enabled": true }
          }
        }
      }
    </script>

    <script type="application/json" id="rn-live-page-config">{!! livePageConfigJson || '{}' !!}</script>
    <script type="module" src="{{asset('js/rawnode-live-page.js')}}"></script>
    <script type="module" src="{{asset('js/rawnode-reactive.js')}}"></script>
    <script type="module" src="{{asset('js/live.js')}}"></script>
    <script type="module" src="{{asset('js/reactive/isomorphic/client/boot.js')}}"></script>

    <!-- Page JS -->
    @yield('pagescript')
  </body>
</html>
```
**File**: `examples/live/enterprise-workspace/resources/views/live/enterprise/activity-timeline.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="activity-title"><h2 id="activity-title">Activity timeline</h2><button type="button" rn-click="refresh">Refresh</button><ol data-rn-live-stream="events">@foreach(events as event)<li data-rn-stream-key="{{ event.id }}">{{ event.type }}</li>@endforeach</ol></section>
```
**File**: `examples/live/enterprise-workspace/resources/views/live/enterprise/attachments.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="attachments-title"><h2 id="attachments-title">Attachments</h2><input type="file" data-rn-live-upload="incident-attachment"><ol>@foreach(attachments as item)<li>{{ item.name }} ({{ item.size }})</li>@endforeach</ol></section>
```
**File**: `examples/live/enterprise-workspace/resources/views/live/enterprise/dashboard.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="enterprise-dashboard-title"><h1 id="enterprise-dashboard-title">Tenant operations</h1><button type="button" rn-click="refresh">Refresh</button><pre>{{ summary }}</pre><small>{{ refreshedAt }}</small></section>
```
**File**: `examples/live/enterprise-workspace/resources/views/live/enterprise/diagnostics.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="diagnostics-title"><h2 id="diagnostics-title">Admin diagnostics</h2><button type="button" rn-click="refresh">Refresh</button><pre>{{ diagnostics }}</pre></section>
```
**File**: `examples/live/enterprise-workspace/resources/views/live/enterprise/incident-board.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="incidents-title"><h2 id="incidents-title">Incidents</h2><form rn-submit="open"><input name="title" maxlength="160" required><button type="submit">Open incident</button></form><ol data-rn-live-stream="incidents">@foreach(incidents as incident)<li data-rn-stream-key="{{ incident.id }}"><strong>{{ incident.title }}</strong> <span>{{ incident.status }}</span><button type="button" rn-click="acknowledge('{{ incident.id }}')">Acknowledge</button><button type="button" rn-click="resolve('{{ incident.id }}')">Resolve</button></li>@endforeach</ol></section>
```
**File**: `examples/live/enterprise-workspace/resources/views/live/enterprise/support-room.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="support-title"><h2 id="support-title">Support room</h2><form rn-submit="send"><textarea name="message" maxlength="1000" required></textarea><button type="submit">Send</button></form><ol>@foreach(messages as item)<li>{{ item.userId }}: {{ item.message }}</li>@endforeach</ol></section>
```
**File**: `examples/live/enterprise-workspace/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { Router } from '#Router';
import TenantDashboard from '../app/Http/Live/TenantDashboard.js';
import IncidentBoard from '../app/Http/Live/IncidentBoard.js';
import SupportRoom from '../app/Http/Live/SupportRoom.js';
import ActivityTimeline from '../app/Http/Live/ActivityTimeline.js';
import FileAttachmentPanel from '../app/Http/Live/FileAttachmentPanel.js';
import AdminDiagnostics from '../app/Http/Live/AdminDiagnostics.js';
const options = (name, title, room) => ({ name, title, room, page: true, sdspa: true, middleware: ['auth', 'tenant'] });
Router.live('/operations', TenantDashboard, options('operations.index', 'Operations', 'tenant.{tenantId}.dashboard'));
Router.live('/operations/incidents', IncidentBoard, options('operations.incidents', 'Incidents', 'tenant.{tenantId}.incidents'));
Router.live('/operations/support', SupportRoom, options('operations.support', 'Support', 'tenant.{tenantId}.support'));
Router.live('/operations/activity', ActivityTimeline, options('operations.activity', 'Activity', 'tenant.{tenantId}.activity'));
Router.live('/operations/attachments', FileAttachmentPanel, options('operations.attachments', 'Attachments', 'tenant.{tenantId}.attachments'));
Router.live('/operations/diagnostics', AdminDiagnostics, options('operations.diagnostics', 'Diagnostics', 'tenant.{tenantId}.diagnostics'));
export default Router;
```
**File**: `examples/live/enterprise-workspace/tests/enterprise.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import IncidentBoard from '../app/Http/Live/IncidentBoard.js';
import SupportRoom from '../app/Http/Live/SupportRoom.js';
import EnforceWorkspacePolicy from '../app/Http/Live/Middleware/EnforceWorkspacePolicy.js';

test('enterprise components isolate room and persistence identities per tenant', async () => {
  const a = new IncidentBoard({ tenantId: 'a' }); await a.mount();
  const b = new IncidentBoard({ tenantId: 'b' }); await b.mount();
  assert.notEqual(a.getBroadcastRoom(), b.getBroadcastRoom());
  assert.notEqual(a._persistBaseKey(), b._persistBaseKey());
  const support = new SupportRoom({ tenantId: 'a', userHash: 'u1' }); await support.mount();
  support.send('Need help');
  assert.equal(support.state.messages.length, 1);
});

test('workspace middleware fails closed for missing authentication and ability', async () => {
  const middleware = new EnforceWorkspacePolicy();
  await assert.rejects(() => middleware.handle({ identity: { tenantId: 'a' }, component: { constructor: { actions: {} }, ctx: { tenantId: 'a' } }, action: 'view', app: null }, async () => true), /Authentication required/);
  const denied = { resolve: (key) => key === 'access' ? { can: async () => false } : null };
  await assert.rejects(() => middleware.handle({ identity: { tenantId: 'a', user: { id: 'u1' } }, component: { constructor: { actions: { update: { ability: 'incidents.update' } } }, ctx: { tenantId: 'a' } }, action: 'update', app: denied }, async () => true), /Ability denied/);
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/enterprise-workspace/tests/enterprise.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Package tests verify tenant key isolation and fail-closed policy middleware. The source files define six complete Live pages.

## Execution Flow

```text
browser directive or public API
    → Live operation identity
    → Live browser control plane
    → LiveClientTransport
    → canonical RawSocketClient
    → LiveProtocolRouter
    → snapshot and scope verification
    → operation ledger and scheduler
    → action middleware and validation
    → component mutation and render
    → acknowledgement and live_response
    → ownership-aware browser reconciliation
    → cleanup and diagnostics
```

## Failure Behavior

Real infrastructure, migrations, auth/session middleware, Redis, upload endpoints, multi-node chaos, and browser certification are required before production rollout.

## Cleanup

The executable examples close every runtime, scheduler, store, browser coordinator, listener, timer, observer, upload task, or cluster subscription they create. Browser examples use component scope or navigation lifecycle disposal where available. Finite Console examples do not start transports.

## Production Notes

Use explicit actions, a non-empty Live secret, server-derived identity and tenant scope, bounded payloads, production room defaults, protected internal routes, deterministic asset publication, and the canonical `node raw serve` lifecycle. Enable Redis and clustering only after health, failure, and shutdown behavior have been validated in the target environment.

## Verification

This example is source-verified against the copied canonical RawNode Live v4.0.1 server/browser graph. Any package test listed above was executed during package construction. A browser integration label does not claim browser execution; scenarios marked **Real-browser validation required** must follow `docs/BROWSER-VALIDATION.md`.

## Validation Status

- Source API checked: yes
- JavaScript syntax checked: yes
- Node test included: yes
- Executed in package validation: yes
- Real-browser execution: not claimed
- External infrastructure execution: not claimed unless explicitly stated
