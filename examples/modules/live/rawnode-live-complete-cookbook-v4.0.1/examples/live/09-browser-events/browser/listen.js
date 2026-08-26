"use strict";
export function listenForNotifications(RawNode, render) {
    const listener = (event) => render(event.detail || event.data || {});
    document.addEventListener("notification:created", listener, { once: false });
    const once = (event) => render({ ...event.detail, first: true });
    document.addEventListener("notification:created", once, { once: true });
    return () => {
        document.removeEventListener("notification:created", listener);
        document.removeEventListener("notification:created", once);
    };
}
