"use strict";

export async function mount(context = {}) {
    const { root, signal, navigationId, state } = context;

    if (!root) {
        throw new Error("SDSPA page target is unavailable.");
    }

    const controller = new AbortController();

    if (signal?.aborted) {
        controller.abort(signal.reason);
    } else {
        signal?.addEventListener?.("abort", () => controller.abort(signal.reason), { once: true });
    }

    root.dataset.sdspaPage = "restaurants";
    root.dataset.sdspaNavigationId = String(navigationId || "");

    const onClick = (event) => {
        const trigger = event.target?.closest?.("[data-sdspa-action]");
        if (!trigger || !root.contains(trigger)) return;

        root.dispatchEvent(
            new CustomEvent("sdspa:page:action", {
                detail: {
                    action: trigger.dataset.sdspaAction,
                    state,
                },
                bubbles: true,
            })
        );
    };

    root.addEventListener("click", onClick, { signal: controller.signal });

    return async () => {
        controller.abort();
        delete root.dataset.sdspaPage;
        delete root.dataset.sdspaNavigationId;
        root.removeAttribute("aria-busy");
    };
}

export async function unmount(context = {}) {
    context.root?.removeAttribute?.("aria-busy");
}
