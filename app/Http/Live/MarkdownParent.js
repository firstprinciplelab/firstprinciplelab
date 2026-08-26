"use strict";

import { LiveComponent, action } from "#live";

export default class MarkdownParent extends LiveComponent {
    static key = "markdown-parent";
    static view = { name: "live.markdown-parent", format: "markdown", options: { components: true } };
    static explicitActions = true;
    static actions = { rerenderParent: action() };

    async mount() {
        await super.mount({ parentRenders: 0 });
    }
    rerenderParent() {
        this.state.parentRenders++;
    }
}
