'use strict';

import { Controller } from '#mvc';
import { listen } from '#rmvc/core/dom.js';
import { Project } from '#rmvc/models/Project.js';

export class DiagnosticsController extends Controller {
  async index(ctx) {
    const report = this._report();
    const root = await ctx.render('rmvc.diagnostics', { report });

    const refresh = root.querySelector('[data-refresh-diagnostics]');
    const output = root.querySelector('[data-diagnostics-json]');
    const network = root.querySelector('[data-network-state]');

    ctx.onCleanup(listen(refresh, 'click', () => {
      const next = this._report();
      if (output) output.textContent = JSON.stringify(next, null, 2);
      if (network) {
        network.textContent = next.realtime?.state || 'disabled';
        network.dataset.state = next.realtime?.state || 'closed';
      }
    }));
  }

  _report() {
    const router = this.router.snapshot();
    const store = this.store.snapshot({ includeModules: true });
    const model = Project.stats();
    const views = this.engine.snapshot();
    const realtime = this.realtime?.snapshot?.() || { state: 'disabled' };

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        routes: router.trie?.routeCount || 0,
        identities: model.identities || 0,
        modules: store.modules?.length || this.store.modules?.size || 0,
        views: views.count || 0,
      },
      router,
      store,
      model,
      views,
      realtime,
    };
  }
}

export default DiagnosticsController;
