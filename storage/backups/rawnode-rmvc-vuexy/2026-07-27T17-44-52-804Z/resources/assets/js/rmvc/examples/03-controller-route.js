'use strict';

import { Controller, Router } from '#mvc';
import { signal, effect } from '#reactivity';
import { ViewRegistryEngine } from '#rmvc/core/ViewRegistryEngine.js';
import { el, listen } from '#rmvc/core/dom.js';

class CounterController extends Controller {
  async show(ctx) {
    const count = signal(0);
    const root = await ctx.render('counter');
    const output = root.querySelector('[data-count]');

    ctx.onCleanup(effect(() => {
      output.textContent = String(count());
    }));

    ctx.onCleanup(listen(root.querySelector('button'), 'click', () => {
      count.set((value) => value + 1);
    }));
  }
}

const engine = new ViewRegistryEngine().register('counter', () => el('section', {},
  el('strong', { dataset: { count: '1' } }, '0'),
  el('button', { type: 'button' }, 'Increment'),
));

const router = new Router(engine, '#app', { mode: 'client', forceClient: true });
const controller = new CounterController({ router });
router.get('/counter', controller.show, { name: 'counter.show' });
