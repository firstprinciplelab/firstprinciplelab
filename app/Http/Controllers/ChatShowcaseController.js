'use strict';

export default class ChatShowcaseController {
  async index(request, response) {
    const showcase = safeResolve(request.app, 'chat.showcase', null)?.() || null;
    return await response.render('chat.showcase', {
      title: 'RawNode Chat Enterprise Foundation',
      lang: 'en',
      showcase,
      assetVersion: safeConfig(request.app)?.assetVersion || '3',
    });
  }

  async data(request, response) {
    const showcase = safeResolve(request.app, 'chat.showcase', null)?.() || null;
    return response.status(showcase?.health?.ready ? 200 : 503).json({ ok: Boolean(showcase), showcase, at: Date.now() });
  }
}

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function safeConfig(app) { try { const c = safeResolve(app, 'config'); return c?.get?.('chat') || c?.chat || {}; } catch { return {}; } }
