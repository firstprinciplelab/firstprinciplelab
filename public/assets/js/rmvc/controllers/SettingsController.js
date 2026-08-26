'use strict';

import { Controller } from '#mvc';
import { formObject } from '#rmvc/core/dom.js';

export class SettingsController extends Controller {
  async index(ctx) {
    await ctx.render('rmvc.settings', {
      settings: {
        theme: this.store.get('theme', 'dark'),
        density: this.store.get('density', 'compact'),
        sidebarCollapsed: this.store.get('sidebarCollapsed', false),
      },
    });
  }

  async update(ctx) {
    const input = formObject(await ctx.req.formData());

    await this.store.transaction(async (store) => {
      const theme = ['light', 'dark', 'system'].includes(input.theme) ? input.theme : 'dark';
      const density = ['compact', 'comfortable'].includes(input.density) ? input.density : 'compact';
      store.set('theme', theme);
      store.set('density', density);
      store.set('sidebarCollapsed', input.sidebarCollapsed === 'true');
    });

    ctx.toast('Application settings saved.', 'success');
    ctx.redirect(this.router.url('rmvc.settings'), 303);
  }
}

export default SettingsController;
