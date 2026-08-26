'use strict';

/**
 * Secure HTTP webhook config source.
 *
 * This plugin intentionally does not mutate config directly unless the target
 * config service exposes applyPatchEnvelope(), installed by enterprise-control-plane.js.
 *
 * Accepted payload:
 * {
 *   id, actor, issuedAt, expiresAt, nonce, env, baseVersion,
 *   ops: [{ op: 'set'|'merge'|'delete', path, value }],
 *   signature: 'hmac-sha256=<hex>'
 * }
 */
export default function httpWebhookSource(http, opts = {}) {
  const o = {
    path: '/config/patch',
    requireSignature: process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production',
    allowUnsignedLocal: process.env.NODE_ENV !== 'production' && process.env.APP_ENV !== 'production',
    respond: true,
    ...opts,
  };

  let server = null;

  async function applyToService(service, body, meta = {}) {
    if (!service || typeof service.applyPatchEnvelope !== 'function') {
      throw new Error('Secure config webhook requires config.applyPatchEnvelope(). Install enterprise-control-plane first.');
    }

    return service.applyPatchEnvelope(body, {
      source: 'http-webhook',
      actor: body?.actor || meta?.actor || 'http-webhook',
      local: meta?.local === true,
      throw: true,
      enterprise: {
        patch: {
          requireSignature: o.requireSignature,
          allowUnsignedLocal: o.allowUnsignedLocal,
          hmacKey: o.hmacKey,
          publicKey: o.publicKey,
          nonceStore: o.nonceStore,
        },
        mutation: o.mutation,
        policy: o.policy,
        enforcePolicy: o.enforcePolicy,
      },
    });
  }

  return {
    name: 'http-webhook-source',
    hooks: [{
      afterCompile() {
        if (server) return;
        const service = this;

        server = http.createWebhookServer({
          path: o.path,
          maxBodyBytes: o.maxBodyBytes || 256 * 1024,
          // If HttpService supports pre-verification, pass these through.
          secret: o.secret,
          hmacKey: o.hmacKey,
          ed25519Key: o.publicKey,
          verifyFn: o.verifyFn,

          async onEvent(body, meta = {}) {
            try {
              const result = await applyToService(service, body, meta);
              if (typeof o.onAccepted === 'function') await o.onAccepted(result, body, meta);
              return result;
            } catch (error) {
              try { service.emit?.('config:webhook:rejected', { error, body, meta }); } catch {}
              if (typeof o.onRejected === 'function') await o.onRejected(error, body, meta);
              throw error;
            }
          },
        });
      },
    }],
    close() {
      if (!server) return;
      try { server.close?.(); } catch {}
      server = null;
    },
  };
}


