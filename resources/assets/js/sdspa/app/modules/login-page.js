"use strict";
export async function mount(context = {}) {
    const { root, signal, navigationId, state } = context;
    if (!root) throw new Error("SDSPA target is unavailable.");
    const controller = new AbortController();
    signal?.addEventListener?.("abort", () => controller.abort(signal.reason), { once: true });
    root.dataset.sdspaModule = "login-page";
    root.dataset.sdspaNavigationId = String(navigationId || "");
    return () => {
        controller.abort();
        delete root.dataset.sdspaModule;
        delete root.dataset.sdspaNavigationId;
    };
}
export async function unmount(context = {}) {
    context.root?.setAttribute?.("aria-busy", "true");
}
