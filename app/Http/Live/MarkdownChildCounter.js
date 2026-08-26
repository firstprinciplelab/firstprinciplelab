"use strict";

import { LiveComponent, action, prop } from "#live";

export default class MarkdownChildCounter extends LiveComponent {
    static key = "markdown-child-counter";
    static props = { title: prop("string").default("Child") };
    static explicitActions = true;
    static actions = { increment: action() };

    async mount() {
        await super.mount({ count: 0 });
    }
    increment() {
        this.state.count++;
    }
    async renderInner() {
        return `<article data-rn-key="child-counter"><strong>${escapeHtml(this.props.title)}</strong><button type="button" rn-click="increment">${this.state.count}</button></article>`;
    }
}

function escapeHtml(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]
    );
}
