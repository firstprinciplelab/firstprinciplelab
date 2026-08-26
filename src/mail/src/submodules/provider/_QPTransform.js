// QP encoder (RFC 2045), soft wrap 76, encode trailing SP/TAB at EOL
class _QPTransform extends Transform {
    constructor() {
        super();
        this._line = 0;
        this._buf = [];
        this._pendingWS = [];
    }
    _pushChunk(str) {
        const b = Buffer.from(str, "utf8");
        this.push(b);
        this._line += b.length;
    }
    _wrap(len) {
        if (this._line + len > 76) {
            this._pushChunk("=\r\n");
            this._line = 0;
        }
    }
    _flushPendingWS(encode) {
        if (this._pendingWS.length === 0) return;
        for (const c of this._pendingWS) {
            if (encode === true) {
                this._wrap(3);
                this._pushChunk("=" + c.toString(16).toUpperCase().padStart(2, "0"));
            } else {
                this._wrap(1);
                this._pushChunk(String.fromCharCode(c));
            }
        }
        this._pendingWS.length = 0;
    }
    _transform(chunk, enc, cb) {
        try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            for (let i = 0; i < buf.length; i++) {
                const c = buf[i];
                if (c === 0x0d) { continue; } // ignore CR, normalize on LF
                if (c === 0x0a) {
                    // Encode trailing spaces/tabs at EOL (RFC 2045)
                    this._flushPendingWS(true);
                    this._pushChunk("\r\n");
                    this._line = 0;
                    continue;
                }
                if (c === 0x20 || c === 0x09) { // space or tab
                    this._pendingWS.push(c);
                    continue;
                }
                // Non-whitespace: preserve prior behavior by encoding pending WS
                this._flushPendingWS(true);

                const isPrintable = (c >= 33 && c <= 60) || (c >= 62 && c <= 126);
                if (isPrintable && c !== 0x3d) { // '=' not allowed unencoded
                    this._wrap(1);
                    this._pushChunk(String.fromCharCode(c));
                } else {
                    this._wrap(3);
                    this._pushChunk("=" + c.toString(16).toUpperCase().padStart(2, "0"));
                }
            }
            cb();
        } catch (e) { cb(e); }
    }
    _flush(cb) {
        try {
            // Stream end: encode any trailing spaces/tabs
            this._flushPendingWS(true);
            cb();
        } catch (e) { cb(e); }
    }
}


