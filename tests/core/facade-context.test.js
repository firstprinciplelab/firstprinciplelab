'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  Session,
  SessionFacade,
  SessionManager,
  SessionTestResponse,
  createSessionMiddleware,
  currentSession,
  currentSessionContext,
} from '../../index.js';

test('Session facade follows the active request across asynchronous boundaries without leaking globally', async () => {
  Session.clearApplication().setResolver(null);
  const manager = new SessionManager({ profile: 'test', secret: 'f'.repeat(64) });
  const middleware = createSessionMiddleware({ manager, writeMode: 'beforeEnd' });
  const req = { method: 'GET', url: '/', headers: {}, socket: { encrypted: false, remoteAddress: '127.0.0.1' }, requestId: 'req-facade' };
  const res = new SessionTestResponse();

  try {
    await middleware(req, res, async () => {
      assert.equal(Session.current(), req.session);
      assert.equal(currentSession(), req.session);
      assert.equal(currentSessionContext()?.requestId, 'req-facade');
      assert.equal(Session.manager(), manager);

      Session.set('user.id', 'u1');
      Session.locale = 'en';
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(Session.get('user.id'), 'u1');
      assert.equal(Session.locale, 'en');
      const bound = Session.bind(() => Session.get('user.id'));
      assert.equal(await Promise.resolve().then(bound), 'u1');
    });

    assert.equal(Session.current({ required: false }), null);
    assert.throws(() => Session.current(), (error) => error?.code === 'SESSION_CONTEXT_UNAVAILABLE');

    const finished = once(res, 'finish');
    res.end();
    await finished;
    await req.sessionCoordinator.wait();
  } finally {
    await manager.close();
    SessionFacade.clearApplication().setResolver(null);
  }
});
