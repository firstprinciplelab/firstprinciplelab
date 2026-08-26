"use strict";
const RawNode = globalThis.RawNode;
const root = document.querySelector('[raw-name="workshop-dashboard"]');
if (root && RawNode?.setLocalState) {
    const listeners = [];
    for (const button of root.querySelectorAll("[data-workshop-tab]")) {
        const handler = () => RawNode.setLocalState(root, "selectedTab", button.getAttribute("data-workshop-tab"));
        button.addEventListener("click", handler);
        listeners.push(() => button.removeEventListener("click", handler));
    }
    const stop = () => {
        for (const dispose of listeners.splice(0)) dispose();
        document.removeEventListener("raw:before-navigate", stop);
    };
    document.addEventListener("raw:before-navigate", stop, { once: true });
}
