// app/Http/Live/LiveComponent.js

export class LiveComponent {
    static dependencies = ['view'];

    constructor(view) {
        this.view = view; // [cite: 7568, 8590]
        this.state = {};
        this.id = null;
    }

   async mount(id, initialState = {}) {
        this.id = id;
        // Ensure count is initialized if not present in the payload
        this.state = { count: 0, ...initialState };
    }

    async render(viewName) {
        // Render the .rnv fragment 
        return await this.view.render(viewName, { id: this.id, ...this.state });
    }
}