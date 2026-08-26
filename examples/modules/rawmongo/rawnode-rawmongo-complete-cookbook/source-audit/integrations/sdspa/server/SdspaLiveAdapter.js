'use strict';

import { safeResolve } from '../support.js';
import { SdspaRenderError } from '../errors/index.js';

/** Passive server adapter for RawNode Live. It never starts a WebSocket server. */
export class SdspaLiveAdapter {
  constructor(options = {}) {
    this.app = options.app || null;
    this.runtime = options.runtime || options.live || null;
  }

  resolve(app = this.app) {
    return this.runtime
      || safeResolve(app, 'live')
      || safeResolve(app, 'live.manager')
      || safeResolve(app, 'live.runtime')
      || null;
  }

  available(app = this.app) {
    const live = this.resolve(app);
    return Boolean(live && (typeof live.renderComponent === 'function' || typeof live.render === 'function'));
  }

  canRender(ComponentClass, options = {}) {
    if (options.live === false || options.integration === 'view' || options.renderer === 'view') return false;
    if (options.live === true || options.integration === 'live' || options.renderer === 'live') return true;
    return typeof ComponentClass === 'function' && Boolean(
      ComponentClass.key
      || ComponentClass.componentName
      || ComponentClass.shouldPersist !== undefined
      || ComponentClass.prototype?.mount
      || ComponentClass.prototype?.render,
    );
  }

  async render(ComponentClass, props = {}, context = {}) {
    const app = context.app || this.app;
    const live = this.resolve(app);
    if (!live) {
      throw new SdspaRenderError('RawNode Live is not registered for this SDSPA route.', {
        code: 'SDSPA_LIVE_SERVICE_MISSING',
      });
    }
    const name = String(
      context.name
      || ComponentClass?.key
      || ComponentClass?.componentName
      || ComponentClass?.name
      || '',
    ).trim();
    if (!name) throw new SdspaRenderError('Unable to infer a Live component name for the SDSPA route.', { code: 'SDSPA_LIVE_COMPONENT_NAME_MISSING' });
    if (typeof ComponentClass === 'function' && typeof live.register === 'function') {
      try { live.register(name, ComponentClass); } catch (error) {
        if (!/already|duplicate|registered/i.test(error?.message || '')) throw error;
      }
    }
    const request = context.req || context.request || null;
    const renderContext = {
      request,
      cookie: request?.headers?.cookie || request?.raw?.headers?.cookie || '',
      room: context.room || null,
      signal: context.signal || request?.signal || null,
      sdspa: true,
    };
    if (typeof live.renderComponent === 'function') return String(await live.renderComponent(name, props || {}, renderContext));
    if (typeof live.render === 'function') return String(await live.render(name, props || {}, renderContext));
    throw new SdspaRenderError('RawNode Live does not expose renderComponent() or render().', { code: 'SDSPA_LIVE_RENDER_UNSUPPORTED' });
  }
}

export default SdspaLiveAdapter;
