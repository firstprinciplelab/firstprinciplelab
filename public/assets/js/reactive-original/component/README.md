# rawnode‑reactive/component

Build‑free, zero‑dependency **component** model that plugs into our signals, directives, live‑DOM morphing, router, and WS stack.

- **No VDOM**. Fine‑grained updates via signals + directive bindings.
- **Non‑blocking**. All DOM work cooperates with the same scheduler lanes/budgets used by directives/bindings/live adapter. 
- **Slots, context, lifecycles, async setup (suspense)**.
- **Scoped CSS** (optional): `<style scoped>` is prefixed to a stable class attached to the mount root.

## Quick Start

```html
<div id="app"></div>
<script type="module">
  import { component, mount } from '#component';
  import { signal } from '#reactive';
  import { html } from '#html.js';

  const App = component('App', () => {
    const count = signal(0);
    const inc = () => count.set(count() + 1);
    const dec = () => count.set(count() - 1);
    return html`
      <div class="container">
        <h1>Welcome to rawnode‑reactive!</h1>
        <div class="row">
          <button r-on:click=${dec}>-</button>
          <span class="count" r-bind:text=${count}></span>
          <button r-on:click=${inc}>+</button>
        </div>
      </div>
      <style scoped>
        .container { text-align:center; font-family: system-ui, Arial, sans-serif; }
        .row { display:inline-flex; gap:.75rem; align-items:center; }
        button { height:2rem; width:2rem; }
      </style>
    `;
  }, { scopedStyles:true });
  mount(App, '#app');
</script>
