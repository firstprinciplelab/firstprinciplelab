class _B64Transform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
    }
    _transform(chunk, enc, cb) {
        try {
            const data = Buffer.concat([this._carry, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8")]);
            const lineBytes = 57;
            let i = 0;
            for (; i + lineBytes <= data.length; i += lineBytes) {
                const slice = data.subarray(i, i + lineBytes);
                this.push(Buffer.from(slice.toString("base64") + "\r\n", "utf8"));
            }
            this._carry = data.subarray(i);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) {
                this.push(Buffer.from(this._carry.toString("base64") + "\r\n", "utf8"));
            }
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

