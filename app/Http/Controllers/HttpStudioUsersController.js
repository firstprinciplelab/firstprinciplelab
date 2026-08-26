'use strict';
import Controller from './Controller.js';
import StoreStudioUserEndpoint from '../Endpoints/Studio/StoreStudioUserEndpoint.js';
import StudioUserResource from '../Resources/StudioUserResource.js';
export default class HttpStudioUsersController extends Controller {
  async store(req, res) {
    req.signal?.throwIfAborted?.();
    const repository = req.app?.resolve?.('users.repository') || this.app?.resolve?.('users.repository');
    if (typeof repository?.create !== 'function') {
      const error = new Error('Users repository is unavailable.');
      error.code = 'USERS_REPOSITORY_UNAVAILABLE';
      error.status = 503;
      throw error;
    }
    const user = await repository.create(req.body, {
      signal: req.signal,
      tenantId: req.tenant?.id || req.tenantId || null,
      actor: req.user || null,
      requestId: req.id || null,
    });
    await req.app?.resolve?.('events')?.dispatchAsync?.('user:created', {
      userId: user.id,
      tenantId: req.tenant?.id || req.tenantId || null,
    }, {
      signal: req.signal,
      context: { correlationId: req.id || null, source: { protocol: 'http', route: StoreStudioUserEndpoint.name } },
    });
    return res.status(201).json({ data: StudioUserResource.transform(user) });
  }
}
