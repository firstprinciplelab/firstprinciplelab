# Complete RawNode Live Workshop

**Source-verified** · **Test-verified** · **Executed in this response** · **Full-page Live** · **SDSPA integration**

**Coverage:** Complete Application A

## Purpose

Provides a complete learning application that combines Counter, Todos, forms, persistence, broadcasting, streaming keys, browser events, hybrid local state, full-page Live, and SDSPA.

## Level

Advanced

## Runtime

RawNode framework; browser; WebSocket; SDSPA; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
live-workshop/
├── .env.example
├── app/Http/Live/WorkshopContactForm.js
├── app/Http/Live/WorkshopCounter.js
├── app/Http/Live/WorkshopDashboard.js
├── app/Http/Live/WorkshopTodos.js
├── resources/assets/js/workshop.js
├── resources/views/layouts/live/app.rnv
├── resources/views/live/workshop/contact-form.rnv
├── resources/views/live/workshop/counter.rnv
├── resources/views/live/workshop/dashboard.rnv
├── resources/views/live/workshop/todos.rnv
├── routes/web.js
├── tests/workshop.test.js
```

## Complete Files

**File**: `examples/live/live-workshop/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=development
APP_DEBUG=true
APP_KEY=replace-with-a-development-secret
LIVE_SECRET=${APP_KEY}
LIVE_TRACE=false
LIVE_STATE_DRIVER=memory
LIVE_CLUSTER_ENABLED=false
LIVE_INTERNAL_ROUTES=true
LIVE_HEALTH_ROUTE=true
LIVE_METRICS_ROUTE=true
SDSPA_ENABLED=true
SDSPA_FAIL_FAST=false
```
**File**: `examples/live/live-workshop/app/Http/Live/WorkshopContactForm.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action, form } from '#live';
export default class WorkshopContactForm extends LiveComponent {
  static key = 'workshop-contact-form';
  static view = 'live.workshop.contact-form';
  static explicitActions = true;
  static actions = { submit: action().validate(([payload]) => payload && typeof payload === 'object') };
  async mount() { await super.mount({ sent: false, form: form({ name: '', email: '', message: '' }).rules({ name: 'required|string|max:80', email: 'required|email', message: 'required|string|max:1000' }).submit('submit').toJSON() }); }
  submit(payload) {
    const contact = form({ name: String(payload.name || ''), email: String(payload.email || ''), message: String(payload.message || '') }).rules({ name: 'required|string|max:80', email: 'required|email', message: 'required|string|max:1000' });
    if (!contact.validate()) { this.state.form = contact.toJSON(); return; }
    this.state.sent = true; this.state.form = contact.toJSON(); this.emit('workshop:contact-sent', { email: contact.get('email') });
  }
}
```
**File**: `examples/live/live-workshop/app/Http/Live/WorkshopCounter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class WorkshopCounter extends LiveComponent {
  static key = 'workshop-counter';
  static view = 'live.workshop.counter';
  static explicitActions = true;
  static actions = { increment: action(), decrement: action(), reset: action() };
  async mount(props = {}) { await super.mount({ count: Number(props.count || 0), step: Number(props.step || 1) }); }
  increment() { this.state.count += this.state.step; this.emit('workshop:counter-changed', { count: this.state.count }); }
  decrement() { this.state.count -= this.state.step; this.emit('workshop:counter-changed', { count: this.state.count }); }
  reset() { this.state.count = 0; }
}
```
**File**: `examples/live/live-workshop/app/Http/Live/WorkshopDashboard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class WorkshopDashboard extends LiveComponent {
  static key = 'workshop-dashboard';
  static view = 'live.workshop.dashboard';
  static explicitActions = true;
  static actions = { refresh: action(), simulateActivity: action() };
  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'rawnode:live:workshop:dashboard';
  static persistFields = ['refreshes', 'activity'];
  static shouldBroadcast = true;
  static broadcastFields = ['refreshes', 'activity'];
  async mount(props = {}) { this.room = 'public.workshop.dashboard'; await super.mount({ refreshes: Number(props.refreshes || 0), activity: [] }); }
  refresh() { this.state.refreshes += 1; }
  simulateActivity() { this.state.activity.unshift({ id: `activity-${Date.now()}`, message: `Refresh ${this.state.refreshes}`, at: new Date().toISOString() }); this.state.activity = this.state.activity.slice(0, 20); }
}
```
**File**: `examples/live/live-workshop/app/Http/Live/WorkshopTodos.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class WorkshopTodos extends LiveComponent {
  static key = 'workshop-todos';
  static view = 'live.workshop.todos';
  static explicitActions = true;
  static actions = { add: action().validate(([title]) => typeof title === 'string' && title.trim().length > 0), toggle: action(), remove: action() };
  static syncAllow = ['draft'];
  async mount(props = {}) { await super.mount({ draft: '', todos: Array.isArray(props.todos) ? props.todos : [] }); }
  add(title = this.state.draft) { const clean = String(title).trim().slice(0, 120); this.state.todos.push({ id: `todo-${this.state.todos.length + 1}`, title: clean, done: false }); this.state.draft = ''; }
  toggle(id) { const todo = this.state.todos.find((entry) => entry.id === String(id)); if (todo) todo.done = !todo.done; }
  remove(id) { this.state.todos = this.state.todos.filter((entry) => entry.id !== String(id)); }
}
```
**File**: `examples/live/live-workshop/resources/assets/js/workshop.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
const RawNode = globalThis.RawNode;
const root = document.querySelector('[raw-name="workshop-dashboard"]');
if (root && RawNode?.setLocalState) {
  const listeners = [];
  for (const button of root.querySelectorAll('[data-workshop-tab]')) {
    const handler = () => RawNode.setLocalState(root, 'selectedTab', button.getAttribute('data-workshop-tab'));
    button.addEventListener('click', handler);
    listeners.push(() => button.removeEventListener('click', handler));
  }
  const stop = () => { for (const dispose of listeners.splice(0)) dispose(); document.removeEventListener('raw:before-navigate', stop); };
  document.addEventListener('raw:before-navigate', stop, { once: true });
}
```
**File**: `examples/live/live-workshop/resources/views/layouts/live/app.rnv`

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
**File**: `examples/live/live-workshop/resources/views/live/workshop/contact-form.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section data-rn-key="workshop-contact" aria-labelledby="workshop-contact-title">
  <h2 id="workshop-contact-title">Contact form</h2>
  @if(sent)
    <p role="status">Message accepted.</p>
  @endif
  <form rn-submit="submit">
    <label>Name <input name="name" autocomplete="name"></label>
    <label>Email <input name="email" type="email" autocomplete="email"></label>
    <label>Message <textarea name="message" maxlength="1000"></textarea></label>
    <button type="submit" rn-loading.attr="aria-busy">Send</button>
  </form>
</section>
```
**File**: `examples/live/live-workshop/resources/views/live/workshop/counter.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section data-rn-key="workshop-counter" aria-labelledby="workshop-counter-title">
  <h2 id="workshop-counter-title">Counter</h2>
  <output aria-live="polite">{{ count }}</output>
  <button type="button" rn-click="decrement" rn-loading.attr="aria-busy">Decrease</button>
  <button type="button" rn-click="reset" rn-loading.attr="aria-busy">Reset</button>
  <button type="button" rn-click="increment" rn-loading.attr="aria-busy">Increase</button>
</section>
```
**File**: `examples/live/live-workshop/resources/views/live/workshop/dashboard.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section data-rn-key="workshop-dashboard" aria-labelledby="workshop-dashboard-title">
  <h1 id="workshop-dashboard-title">RawNode Live Workshop</h1>
  <p>Refreshes: <output aria-live="polite">{{ refreshes }}</output></p>
  <button type="button" rn-click="refresh" rn-loading.class="is-loading">Refresh</button>
  <button type="button" rn-click="simulateActivity">Add activity</button>
  <div data-rn-owner="hybrid" data-rn-live-local='{"selectedTab":"activity"}'>
    <button type="button" data-workshop-tab="activity">Activity</button>
    <button type="button" data-workshop-tab="diagnostics">Diagnostics</button>
  </div>
  <ol data-rn-live-stream="activity">
    @foreach(activity as item)
      <li data-rn-stream-key="{{ item.id }}">{{ item.message }} — {{ item.at }}</li>
    @endforeach
  </ol>
</section>
```
**File**: `examples/live/live-workshop/resources/views/live/workshop/todos.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section data-rn-key="workshop-todos" aria-labelledby="workshop-todos-title">
  <h2 id="workshop-todos-title">Todos</h2>
  <form rn-submit="add">
    <label>New todo <input name="draft" rn-model.defer="draft" maxlength="120"></label>
    <button type="submit" rn-loading.attr="aria-busy">Add</button>
  </form>
  <ul data-rn-live-stream="todos">
    @foreach(todos as todo)
      <li data-rn-stream-key="{{ todo.id }}">
        <button type="button" rn-click="toggle('{{ todo.id }}')">{{ todo.done ? 'Undo' : 'Done' }}</button>
        <span>{{ todo.title }}</span>
        <button type="button" rn-click="remove('{{ todo.id }}')">Remove</button>
      </li>
    @endforeach
  </ul>
</section>
```
**File**: `examples/live/live-workshop/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { Router } from '#Router';
import WorkshopCounter from '../app/Http/Live/WorkshopCounter.js';
import WorkshopTodos from '../app/Http/Live/WorkshopTodos.js';
import WorkshopContactForm from '../app/Http/Live/WorkshopContactForm.js';
import WorkshopDashboard from '../app/Http/Live/WorkshopDashboard.js';

Router.live('/workshop', WorkshopDashboard, { name: 'workshop.index', page: true, sdspa: true, title: 'RawNode Live Workshop', room: 'public.workshop.dashboard' });
Router.live('/workshop/counter', WorkshopCounter, { name: 'workshop.counter', page: true, sdspa: true, title: 'Workshop Counter', props: { count: 0, step: 1 } });
Router.live('/workshop/todos', WorkshopTodos, { name: 'workshop.todos', page: true, sdspa: true, title: 'Workshop Todos' });
Router.live('/workshop/contact', WorkshopContactForm, { name: 'workshop.contact', page: true, sdspa: true, title: 'Workshop Contact' });
export default Router;
```
**File**: `examples/live/live-workshop/tests/workshop.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '#live';
import LiveTestCase from '../../../vendor/rawnode-live/server/src/testing/LiveTestCase.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';
import WorkshopCounter from '../app/Http/Live/WorkshopCounter.js';
import WorkshopTodos from '../app/Http/Live/WorkshopTodos.js';

test('workshop counter and todo flows execute through the canonical runtime', async () => {
  const app = new FakeApp({ view: createView({
    'live.workshop.counter': ({ count }) => `<output>${count}</output>`,
    'live.workshop.todos': ({ todos }) => `<ul>${todos.map((todo) => `<li>${todo.title}</li>`).join('')}</ul>`,
  }) });
  const runtime = new LiveRuntime(app, { secret: 'workshop-test-secret', actions: { explicit: true } });
  runtime.register('workshop-counter', WorkshopCounter);
  runtime.register('workshop-todos', WorkshopTodos);
  app.instance('live', runtime);
  try {
    const counter = await LiveTestCase.mount(app, 'workshop-counter', { count: 2, step: 3 });
    await counter.call('increment');
    counter.assertState({ count: 5 });
    const todos = await LiveTestCase.mount(app, 'workshop-todos');
    await todos.call('add', ['Ship the handbook']);
    assert.equal(todos.state().todos[0].title, 'Ship the handbook');
  } finally { await runtime.close(); }
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/live-workshop/tests/workshop.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Package tests execute Counter and Todo flows through LiveRuntime and signed snapshots. In a real RawNode application the four routes render as Live pages.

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

Real browser, WebSocket, View compiler, and SDSPA behavior require execution in a complete RawNode application.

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
