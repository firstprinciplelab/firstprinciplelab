'use strict';

// resources/assets/js/app/components/functional/MyFirstComponent.js
import { component, html } from '#component';

export default component('MyFirstComponent', (props, ctx) => {
  const count = ctx.signal(Number(props.count || 0));
  return html`
  <section>
    <h2>MyFirstComponent</h2>
    <output>${count}</output>
    <button type="button" r-on:click=${() => count.set((value) => value + 1)}>Increment</button>
  </section>`;
});
