"use strict";
// resources/assets/js/sdspa/app/modules/my-first-page.js
export async function mount(context = {}) {
    const { root, signal, navigationId, state } = context;
    if (!root) throw new Error("SDSPA page target is unavailable.");
    const controller = new AbortController();
    signal?.addEventListener?.("abort", () => controller.abort(signal.reason), { once: true });
    root.dataset.sdspaPage = "my-first-page";
    root.dataset.sdspaNavigationId = String(navigationId || "");
    const onClick = (event) => {
        const trigger = event.target?.closest?.("[data-sdspa-action]");
        if (!trigger) return;
        root.dispatchEvent(
            new CustomEvent("sdspa:page:action", {
                detail: { action: trigger.dataset.sdspaAction, state },
                bubbles: true,
            })
        );
    };
    root.addEventListener("click", onClick, { signal: controller.signal });
    return () => {
        controller.abort();
        delete root.dataset.sdspaPage;
        delete root.dataset.sdspaNavigationId;
    };
}

export async function unmount(context = {}) {
    context.root?.setAttribute?.("aria-busy", "true");
}
