'use strict';

import OfficialDocsController from './OfficialDocsController.js';

/**
 * RawNode Live documentation controller.
 *
 * The existing OfficialDocsController remains the rendering authority. This
 * controller only exposes an exact-route entry point for the deeper Live
 * documentation catalogue, without altering generic documentation routing.
 */
export default class LiveDocsController extends OfficialDocsController {
  async show(req, res) {
    const pathname = requestPath(req);
    return await this.renderPath(req, res, pathname);
  }
}

function requestPath(req) {
  const raw = String(req?.url || req?.path || '/');
  try {
    return new URL(raw, 'http://rawnode.local').pathname;
  } catch {
    return raw.split('?')[0].split('#')[0] || '/';
  }
}
