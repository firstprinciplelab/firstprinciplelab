"use strict";
import { ClientWsRouter } from "#ws-client";
import ChatStore from "../stores/ChatStore.js";
import ChatClientController from "../controllers/ChatClientController.js";
export function createChatClientApplication({
    socket,
    manifest,
    app = null,
    container = null,
    store = new ChatStore(),
} = {}) {
    if (!socket) throw new TypeError("ChatClientApplication requires a RawSocketClient.");
    const controller = new ChatClientController(store);
    const router = new ClientWsRouter({
        socket,
        manifest,
        app,
        container,
        production: !globalThis.RawNode?.debug,
        strictManifest: true,
        autoAttach: false,
        timeoutMs: 30000,
        middlewareTimeoutMs: 5000,
        middlewareMaxDepth: 32,
        duplicatePolicy: "error",
    });
    router.namespace("/chat", () => {
        router
            .event("message:new", (request) => controller.messageCreated(request))
            .name("chat.message.created")
            .maxPayload(65536)
            .tags("chat", "message", "read");
        router.command("message:send", {
            name: "chat.message.send",
            ack: { mode: "required", timeoutMs: 5000 },
            maxPayloadBytes: 32768,
            timeoutMs: 10000,
        });
        router.connection(() => store.setConnection("connected"));
        router.disconnect(() => store.setConnection("disconnected"));
    });
    router.compile().attach();
    return Object.freeze({
        router,
        store,
        sendMessage(roomId, body) {
            return router.route("chat.message.send").timeout(5000).send({ roomId, body });
        },
        close() {
            return router.close();
        },
    });
}
export default createChatClientApplication;
