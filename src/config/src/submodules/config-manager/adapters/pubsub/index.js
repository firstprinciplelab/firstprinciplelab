'use strict';

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function resolvePatchTarget(cm) {
  if (cm && typeof cm.applyPatchEnvelope === 'function') return cm;
  if (cm?.config && typeof cm.config.applyPatchEnvelope === 'function') return cm.config;
  if (cm?._config && typeof cm._config.applyPatchEnvelope === 'function') return cm._config;
  if (cm?._cfg && typeof cm._cfg.applyPatchEnvelope === 'function') return cm._cfg;
  return null;
}

function safePublish(bus, topic, payload) {
  try {
    if (bus && typeof bus.publish === 'function') return bus.publish(topic, payload);
  } catch {}
  return undefined;
}

/**
 * Secure PubSub bridge for ConfigManager / ConfigService patches.
 *
 * Default behavior is fail-closed when an enterprise patch target is available:
 * signed envelopes are routed to config.applyPatchEnvelope(). If there is no
 * enterprise target, records are only forwarded to cm.write() when explicitly
 * enabled with allowUnsignedFallback:true.
 */
export default function attachPubSub(cm, bus, opts = {}) {
  const o = {
    ingestTopic: 'cfg.patch',
    changeTopic: 'cfg.change',
    invalidTopic: 'cfg.invalid',
    rejectedTopic: 'cfg.rejected',
    noopTopic: 'cfg.noop',
    overflowPolicy: 'drop-new',
    allowUnsignedFallback: false,
    requireSignature: process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production',
    ...opts,
  };

  const target = resolvePatchTarget(cm);

  const subId = bus.subscribe(o.ingestTopic, async (payload, ctx = {}) => {
    const envelopes = asArray(payload);

    for (const envelope of envelopes) {
      try {
        if (target) {
          const result = await target.applyPatchEnvelope(envelope, {
            source: 'pubsub',
            actor: envelope?.actor || ctx?.actor || 'pubsub',
            throw: true,
            enterprise: {
              patch: {
                requireSignature: o.requireSignature,
                hmacKey: o.hmacKey,
                publicKey: o.publicKey,
                nonceStore: o.nonceStore,
              },
              mutation: o.mutation,
              policy: o.policy,
              enforcePolicy: o.enforcePolicy,
            },
          });
          safePublish(bus, o.changeTopic, result);
          continue;
        }

        if (o.allowUnsignedFallback === true && cm && typeof cm.write === 'function') {
          cm.write(envelope);
          continue;
        }

        throw new Error('No enterprise config patch target found; refusing unsigned fallback.');
      } catch (error) {
        const event = {
          type: 'rejected',
          error: { message: error.message, code: error.code || 'CONFIG_PUBSUB_PATCH_REJECTED' },
          source: { kind: 'pubsub', topic: o.ingestTopic },
        };
        safePublish(bus, o.rejectedTopic, event);
        try { cm?.emit?.('config:patch:rejected', event); } catch {}
      }
    }
  }, { overflowPolicy: o.overflowPolicy });

  if (cm && typeof cm.on === 'function') {
    cm.on('data', (evt) => {
      if (evt && evt.type === 'change') safePublish(bus, o.changeTopic, evt);
      else if (evt && evt.type === 'invalid') safePublish(bus, o.invalidTopic, evt);
      else if (evt && evt.type === 'noop') safePublish(bus, o.noopTopic, evt);
    });

    cm.once?.('close', () => {
      try { bus.unsubscribe(subId); } catch {}
    });
  }

  return { subId, target: target ? 'enterprise' : 'fallback' };
}


