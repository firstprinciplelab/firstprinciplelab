"use strict";
export default function editorWebSocketRoutes(ws, app) {
    const bridge = app.resolve?.("editor.realtime");
    return bridge?.attach?.(ws);
}
