import fs from "node:fs";
import path from "node:path";
import mime from '../../mime/index.js'; // Import your new module

export class StaticFileMiddleware {
    constructor(publicPath) {
        this.publicPath = publicPath;
        // 🗑️ DELETED: The massive this.mimeTypes object is no longer needed!
    }

    async handle(req, res, next) {
        const method = (typeof req.method === 'function') ? req.method() : req.method;
        if (method !== "GET" && method !== "HEAD") return next();

        const requestPath = (typeof req.path === 'function') ? req.path() : req.path;
        
        // Optimization: Skip disk check if it doesn't look like a file
        if (!requestPath.includes('.')) return next();

        const safePath = path.normalize(requestPath).replace(/^(\.\.[\/\\])+/, "");
        const filePath = path.join(this.publicPath, safePath);

        if (!filePath.startsWith(this.publicPath)) return next();

        try {
            const stats = await fs.promises.stat(filePath);

            if (stats.isFile()) {
                // ✨ NEW: Use rawnode-mime for lookup
                // It automatically handles charset for text types too!
                const contentType = mime.contentType(filePath) || "application/octet-stream";

                if (res.setHeader) {
                    res.setHeader("Content-Type", contentType);
                    res.setHeader("Content-Length", stats.size);
                }

                const readStream = fs.createReadStream(filePath);
                readStream.pipe(res.raw || res);

                return new Promise((resolve, reject) => {
                    readStream.on("end", resolve);
                    readStream.on("error", reject);
                });
            }
        } catch (e) {
            // File not found -> Pass to next middleware
        }

        return next();
    }
}