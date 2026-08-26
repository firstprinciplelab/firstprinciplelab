import crypto from 'node:crypto';

export class RedisEventBridge {
    constructor(app, options = {}) {
        this.app = app;
        const config = this._safeResolve('config');
        const bridgeCfg = config?.get?.('app.events.bridge.redis') || {};

        this.dispatcher = this._safeResolve('events');
        this.publisher = this._safeResolve('redis.publisher') || this._safeResolve('redis');
        this.subscriber = this._safeResolve('redis.subscriber');

        this.channel = options.channel ?? bridgeCfg.channel ?? process.env.EVENTS_REDIS_CHANNEL ?? 'events';
        this.nodeId = options.nodeId ?? bridgeCfg.nodeId ?? process.env.NODE_ID ?? crypto.randomUUID();
        
        // 1. DENY LIST: Block internal events that contain circular objects or are too noisy
        this.deny = options.deny ?? bridgeCfg.deny ?? [
            'internal:*', 
            'redis:*', 
            'http:*',       // 👈 Blocks 'http:request:received'
            'container:*',  // 👈 Blocks 'container:resolving'
            'db:*'
        ];
        this.allow = options.allow ?? bridgeCfg.allow ?? null;

        this._suppress = 0;
        this._started = false;
    }

    async start() {
        if (this._started) return;
        this._started = true;

        if (!this.publisher || !this.subscriber || !this.dispatcher) {
            console.warn('[RedisEventBridge] ⚠️ Missing services');
            return;
        }

        console.log(`[RedisEventBridge] 🌉 Bridging on "${this.channel}" (Node: ${this.nodeId.substring(0, 8)}...)`);

        // Subscribe using your Custom Client API
        this.subscriber.on('message', (channel, message) => {
            if (channel === this.channel) {
                this._handleInbound(message);
            }
        });

        if (typeof this.subscriber.subscribe === 'function') {
            this.subscriber.subscribe(this.channel);
        }

        console.log(`[RedisEventBridge] 🔌 PubSub Connection Established`);

        // Outbound
        const outboundHandler = (eventName, ...args) => this._publish(eventName, args);
        
        if (typeof this.dispatcher.onAny === 'function') {
            this.dispatcher.onAny(outboundHandler);
        } else {
            this.dispatcher.on('*', outboundHandler);
        }
    }

    _publish(eventName, args) {
        if (this._suppress > 0) return;
        if (!this._shouldBridgeEvent(eventName)) return;

        const packet = {
            v: 1,
            id: crypto.randomUUID(),
            node: this.nodeId,
            ts: Date.now(),
            event: eventName,
            args,
        };

        // 2. SAFE STRINGIFY: Catch circular reference errors silently
        const msg = this._safeStringify(packet);
        
        if (!msg) {
            // Optional: Log warnings for unserializable events that passed the deny filter
            // console.warn(`[RedisEventBridge] ⚠️ Could not serialize "${eventName}"`);
            return;
        }

        this.publisher.publish(this.channel, msg);
        
        console.log(`[RedisEventBridge] 📤 Publishing "${eventName}"...`);
    }

    _handleInbound(rawMessage) {
        let packet;
        try {
            packet = JSON.parse(rawMessage);
        } catch { return; }

        if (!packet || packet.v !== 1) return;
        if (packet.node === this.nodeId) return; 

        console.log(`[RedisEventBridge] 📥 Received "${packet.event}" from ${packet.node.substring(0, 8)}...`);

        if (!this._shouldBridgeEvent(packet.event)) return;

        this._suppress++;
        try {
            this.dispatcher.dispatch(packet.event, ...packet.args);
        } finally {
            this._suppress--;
        }
    }

    _shouldBridgeEvent(eventName) {
        if (this._matchesAny(this.deny, eventName)) return false;
        if (Array.isArray(this.allow) && this.allow.length > 0) return this._matchesAny(this.allow, eventName);
        return true;
    }
    
    _matchesAny(patterns, eventName) {
        return patterns.some(p => {
             const re = new RegExp(`^${p.replace(/\*/g, '.*')}$`);
             return re.test(eventName);
        });
    }

    // 3. HELPER: Safe JSON Stringify
    _safeStringify(value) {
        try {
            return JSON.stringify(value);
        } catch (e) {
            return null;
        }
    }

    _safeResolve(key) { try { return this.app?.resolve?.(key); } catch { return null; } }
}
