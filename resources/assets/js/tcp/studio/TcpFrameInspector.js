"use strict";
export class TcpFrameInspector {
    inspect(frame) {
        const value = frame instanceof Uint8Array ? frame : new TextEncoder().encode(String(frame ?? ""));
        return Object.freeze({ bytes: value.byteLength, preview: Array.from(value.slice(0, 32)) });
    }
}
export default TcpFrameInspector;
