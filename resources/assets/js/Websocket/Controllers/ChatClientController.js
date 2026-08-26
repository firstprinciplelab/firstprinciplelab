"use strict";
export default class ChatClientController {
    constructor(store) {
        this.store = store;
    }
    async messageCreated(request) {
        request.signal?.throwIfAborted?.();
        this.store?.upsert?.(request.payload);
        globalThis.document?.dispatchEvent?.(new CustomEvent("chat:message:new", { detail: request.payload }));
    }
}
