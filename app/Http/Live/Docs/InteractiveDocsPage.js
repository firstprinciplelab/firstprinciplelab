"use strict";

// app/Http/Live/Docs/InteractiveDocsPage.js
import { LiveComponent, action } from "#live";

export default class InteractiveDocsPage extends LiveComponent {
    static key = "docs-interactive-page";
    static view = {
        name: "docs.live.interactive-example",
        format: "markdown",
        trust: "application",
        options: {
            layout: "layouts.live.docs",
            toc: true,
            tocDepth: 3,
            components: true,
            pageModules: ["docs"],
            sdspaRegions: ["#layout-menu"],
            morph: false,
            title: "Interactive RawNode Live Documentation",
        },
    };
    static explicitActions = true;
    static actions = { increment: action(), decrement: action(), reset: action() };

    async mount() {
        await super.mount({ count: 0, step: 1 });
    }
    increment() {
        this.state.count += this.state.step;
    }
    decrement() {
        this.state.count -= this.state.step;
    }
    reset() {
        this.state.count = 0;
    }
}
