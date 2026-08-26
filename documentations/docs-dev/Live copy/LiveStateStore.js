// app/Http/Live/LiveStateStore.js
export class LiveStateStore {
    static dependencies = ['cache.manager']; // Resolved from CacheServiceProvider [cite: 1039]

    constructor(cacheManager) {
        // We use a dedicated named store for Live components 
        this.cache = cacheManager.store('live_state'); 
    }

    /**
     * Generate a unique key for the component instance state.
     */
    _key(componentId) {
        return `live:state:${componentId}`;
    }

    /**
     * Persist component state.
     */
    async save(componentId, state, ttl = 3600) {
        // RawNodeCache.set is optimized for fast storage [cite: 992]
        return await this.cache.set(this._key(componentId), state, ttl);
    }

    /**
     * Retrieve component state.
     */
    async get(componentId) {
        return await this.cache.get(this._key(componentId));
    }

    /**
     * Clear state on component destruction.
     */
    async clear(componentId) {
        return await this.cache.del(this._key(componentId));
    }
}