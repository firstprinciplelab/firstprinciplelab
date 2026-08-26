// app/Http/Live/LiveComponent.js
export class LiveComponent {
    static dependencies = ['view', 'live.state']; // 'live.state' will point to LiveStateStore

    constructor(view, stateStore) {
        this.view = view;
        this.stateStore = stateStore;
        this.id = null; // Unique ID per component instance on the page
        this.state = {};
    }

    /**
     * Hydrate from cache if available, otherwise use initial data.
     */
    async mount(id, initialData = {}) {
        this.id = id;
        const persisted = await this.stateStore.get(this.id);
        
        this.state = persisted ? persisted : initialData;
    }

    /**
     * Persist current state to high-performance cache.
     */
    async persist() {
        await this.stateStore.save(this.id, this.state);
    }

    async render(viewName) {
        // Use ViewServiceProvider's RawView to render the fragment [cite: 387, 407]
        return await this.view.render(viewName, this.state);
    }
}